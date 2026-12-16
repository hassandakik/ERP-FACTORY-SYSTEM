import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { and, eq, gte, inArray, isNull, lt, lte, sql } from "drizzle-orm";
import type { Express, Request, Response } from "express";
import { requireAuth, requireNonPOS } from "../../auth";
import { db, pool } from "../../db";
import { getErrorMessage } from "../../lib/httpHandlers";
import { debitMinusCredit, signedOpeningBalance, sumMoney, toMoney } from "../../lib/money";
import { hasCompanyFeaturePermissions, requirePageAccess, requirePermission } from "../../lib/permissionMiddleware";
import { runWithPinnedDbClient } from "../../lib/pinnedDbClient";
import { retailAllowedLocationIds } from "../pos/retailLocationAccess";
import { getPosTransferScopes, isStockTransferVoucherType } from "../../services/pos/posDaybookTransferAccess";
import { withPosZmwNativeTotals } from "../../services/pos/posVoucherNativeTotals";
import { ActiveCompanyPermissionContextError, getActiveCompanyPermissionContext } from "../../services/security/activeCompanyPermissionContext";
import { storage } from "../../storage";
import { ledgerAccounts, locations, voucherEntries, vouchers } from "@shared/schema";
import { monthlyStatementAccountIds } from "./reportsLedgerRoutesMonthlyStatementAccountIds";
import { loadAccountListBalances } from "../accounts/loadAccountListBalances";
import { buildAccountListEntries } from "../accounts/buildAccountListEntries";
import { supplierService } from "../suppliers/supplierService";
import { customerService } from "../customers/customerService";
import { keepRoutineVoucher } from "../../services/accounting/operationalCorrectionVisibility";
import {
  isInternalFactoryAdvanceReconciliation,
  isInternalHistoricalSupplierCatchup,
} from "../../services/accounting/internalHistoricalSupplierRoutineVisibility";

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function exactDay(value: unknown): value is string {
  if (typeof value !== "string" || !ISO_DAY.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
}

function onlyQuery(req: Request, keys: readonly string[]): boolean {
  return Object.keys(req.query).every((key) => keys.includes(key)) &&
    Object.values(req.query).every((value) => !Array.isArray(value));
}

async function repeatableRead<T>(work: () => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const result = await runWithPinnedDbClient(client, work);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function ledgerAccount(companyId: number, accountId: number) {
  return db
    .select({
      id: ledgerAccounts.id,
      code: ledgerAccounts.code,
      name: ledgerAccounts.name,
      openingBalance: ledgerAccounts.openingBalance,
      openingBalanceSide: ledgerAccounts.openingBalanceSide,
    })
    .from(ledgerAccounts)
    .where(and(eq(ledgerAccounts.id, accountId), eq(ledgerAccounts.companyId, companyId), isNull(ledgerAccounts.deletedAt)))
    .limit(1)
    .then((rows) => rows[0] ?? null);
}

async function openingBalance(
  companyId: number,
  accountIds: number[],
  account: NonNullable<Awaited<ReturnType<typeof ledgerAccount>>>,
  startDate: string,
  useBaseAmounts: boolean
) {
  const debit = useBaseAmounts
    ? sql<string>`COALESCE(SUM(NULLIF(COALESCE(${voucherEntries.baseDebitAmount}, ${voucherEntries.debitAmount}), 'NaN')), 0)::text`
    : sql<string>`COALESCE(SUM(NULLIF(${voucherEntries.debitAmount}, 'NaN')), 0)::text`;
  const credit = useBaseAmounts
    ? sql<string>`COALESCE(SUM(NULLIF(COALESCE(${voucherEntries.baseCreditAmount}, ${voucherEntries.creditAmount}), 'NaN')), 0)::text`
    : sql<string>`COALESCE(SUM(NULLIF(${voucherEntries.creditAmount}, 'NaN')), 0)::text`;
  const rows = await db
    .select({ debit, credit })
    .from(voucherEntries)
    .innerJoin(vouchers, eq(voucherEntries.voucherId, vouchers.id))
    .where(and(
      inArray(voucherEntries.ledgerAccountId, accountIds),
      eq(vouchers.companyId, companyId),
      isNull(vouchers.deletedAt),
      eq(vouchers.optional, false),
      lt(vouchers.voucherDate, startDate)
    ));
  return toMoney(0)
    .minus(signedOpeningBalance(account.openingBalance, account.openingBalanceSide || "Dr"))
    .minus(debitMinusCredit(rows.map((row) => ({ debitAmount: row.debit, creditAmount: row.credit }))));
}

async function monthlyProjection(companyId: number, accountId: number, startDate: string, endDate: string) {
  const account = await ledgerAccount(companyId, accountId);
  if (!account) return null;
  const accountIds = await monthlyStatementAccountIds(companyId, accountId);
  const opening = await openingBalance(companyId, accountIds, account, startDate, true);
  const monthExpression = sql<number>`EXTRACT(MONTH FROM ${vouchers.voucherDate})::int`;
  const rows = await db
    .select({
      month: monthExpression,
      debit: sql<string>`COALESCE(SUM(NULLIF(COALESCE(${voucherEntries.baseDebitAmount}, ${voucherEntries.debitAmount}), 'NaN')), 0)::text`,
      credit: sql<string>`COALESCE(SUM(NULLIF(COALESCE(${voucherEntries.baseCreditAmount}, ${voucherEntries.creditAmount}), 'NaN')), 0)::text`,
    })
    .from(voucherEntries)
    .innerJoin(vouchers, eq(voucherEntries.voucherId, vouchers.id))
    .where(and(
      inArray(voucherEntries.ledgerAccountId, accountIds),
      eq(vouchers.companyId, companyId),
      isNull(vouchers.deletedAt),
      eq(vouchers.optional, false),
      gte(vouchers.voucherDate, startDate),
      lte(vouchers.voucherDate, endDate)
    ))
    .groupBy(monthExpression);
  const byMonth = new Map(rows.map((row) => [Number(row.month), row]));
  let running = opening;
  const months = MONTH_NAMES.map((monthName, index) => {
    const row = byMonth.get(index + 1);
    const debit = toMoney(row?.debit ?? 0);
    const credit = toMoney(row?.credit ?? 0);
    running = running.plus(credit).minus(debit);
    return { month: index + 1, monthName, debit: debit.toNumber(), credit: credit.toNumber(), closingBalance: running.toNumber() };
  });
  return {
    account: { id: account.id, code: account.code, name: account.name },
    openingBalance: opening.toNumber(),
    months,
    grandTotal: {
      debit: sumMoney(months.map((row) => row.debit)).toNumber(),
      credit: sumMoney(months.map((row) => row.credit)).toNumber(),
      closingBalance: running.toNumber(),
    },
    dateRange: { startDate, endDate },
  };
}

async function periodProjection(companyId: number, accountId: number, year: number, month: number, startDate: string, endDate: string) {
  const account = await ledgerAccount(companyId, accountId);
  if (!account) return null;
  const accountIds = await monthlyStatementAccountIds(companyId, accountId);
  const opening = await openingBalance(companyId, accountIds, account, startDate, false);
  const rows = await db
    .select({
      debit: sql<string>`COALESCE(SUM(NULLIF(${voucherEntries.debitAmount}, 'NaN')), 0)::text`,
      credit: sql<string>`COALESCE(SUM(NULLIF(${voucherEntries.creditAmount}, 'NaN')), 0)::text`,
    })
    .from(voucherEntries)
    .innerJoin(vouchers, eq(voucherEntries.voucherId, vouchers.id))
    .where(and(
      inArray(voucherEntries.ledgerAccountId, accountIds),
      eq(vouchers.companyId, companyId),
      isNull(vouchers.deletedAt),
      eq(vouchers.optional, false),
      gte(vouchers.voucherDate, startDate),
      lte(vouchers.voucherDate, endDate)
    ));
  const debit = toMoney(rows[0]?.debit ?? 0);
  const credit = toMoney(rows[0]?.credit ?? 0);
  return {
    companyId,
    account: { id: account.id, code: account.code, name: account.name },
    startDate,
    endDate,
    year,
    month,
    monthName: MONTH_NAMES[month - 1],
    openingBalance: opening.toNumber(),
    totals: { debit: debit.toNumber(), credit: credit.toNumber() },
    closingBalance: opening.plus(credit).minus(debit).toNumber(),
  };
}

async function denyNonPosWithoutDaybookPage(req: Request, res: Response): Promise<boolean> {
  const context = await getActiveCompanyPermissionContext(req);
  if (hasRolePermission(context.role, "pos.terminal")) return false;
  if (await hasCompanyFeaturePermissions(req, ["page_pos_daybook"])) return false;
  res.status(403).json({ message: "POS Daybook access required" });
  return true;
}

async function posDaybookProjection(req: Request, res: Response) {
  const context = await getActiveCompanyPermissionContext(req);
  if (await denyNonPosWithoutDaybookPage(req, res)) return null;
  if (!onlyQuery(req, ["date", "locationId"]) || !exactDay(req.query.date)) {
    res.status(400).json({ message: "An exact date and permitted location are required" });
    return null;
  }
  const locationId = Number(req.query.locationId);
  if (typeof req.query.locationId !== "string" || !Number.isSafeInteger(locationId) || locationId <= 0) {
    res.status(400).json({ message: "An exact date and permitted location are required" });
    return null;
  }
  const allowed = await retailAllowedLocationIds(req, context.companyId);
  if (allowed && !allowed.has(locationId)) {
    res.status(403).json({ message: "You are not assigned to this Retail location" });
    return null;
  }
  const location = await db
    .select({ id: locations.id, name: locations.name })
    .from(locations)
    .where(and(eq(locations.id, locationId), eq(locations.companyId, context.companyId)))
    .limit(1)
    .then((rows) => rows[0] ?? null);
  if (!location) {
    res.status(404).json({ message: "Location not found" });
    return null;
  }
  const raw = (await storage.getVouchersByDateRange(context.companyId, req.query.date, req.query.date))
    .filter((row) => row.optional === false && (row.voucherType === "Sales" || isStockTransferVoucherType(row.voucherType)));
  const transferScopes = await getPosTransferScopes(
    context.companyId,
    raw.filter((row) => isStockTransferVoucherType(row.voucherType)).map((row) => row.id),
    new Map([[location.id, location.name]])
  );
  const visible = raw.flatMap((row) => {
    if (isStockTransferVoucherType(row.voucherType)) {
      const scope = transferScopes.get(row.id);
      return scope ? [{ ...row, locationId, locationName: location.name, totalAmount: "0" }] : [];
    }
    return row.locationId === locationId ? [row] : [];
  });
  if (visible.length > 20_000) {
    res.status(413).json({ message: "Selected POS Daybook day is too large for offline preparation" });
    return null;
  }
  const enriched = await withPosZmwNativeTotals(visible);
  const rows = enriched
    .map((row) => ({
      voucherType: row.voucherType,
      voucherDate: row.voucherDate,
      optional: false,
      totalAmount: row.totalAmount,
      currency: row.currency ?? null,
      nativeZmwTotal: row.nativeZmwTotal ?? null,
      locationId,
      locationName: location.name,
      createdAt: row.createdAt,
    }))
    .sort((left, right) => String(left.createdAt).localeCompare(String(right.createdAt)) || left.voucherType.localeCompare(right.voucherType));
  return { context, location, date: req.query.date, rows };
}

function sendContextError(res: Response, error: unknown) {
  if (error instanceof ActiveCompanyPermissionContextError)
    return res.status(error.status).json({ message: error.message, code: error.code });
  return res.status(500).json({ message: getErrorMessage(error) });
}

export function registerOfflineLedgerPosReportRoutes(app: Express) {
  app.get(
    "/api/offline-reports/voucher-history",
    requireAuth,
    requireNonPOS,
    requirePermission("mod_accounting"),
    requirePageAccess("page_vouchers"),
    async (req, res) => {
      try {
        const startDate = req.query.startDate;
        const endDate = req.query.endDate;
        if (!onlyQuery(req, ["startDate", "endDate"]) || !exactDay(startDate) || !exactDay(endDate) || startDate > endDate)
          return res.status(400).json({ message: "An exact voucher-history date range is required" });
        const rangeDays = Math.round((Date.parse(`${endDate}T00:00:00.000Z`) - Date.parse(`${startDate}T00:00:00.000Z`)) / 86_400_000) + 1;
        if (rangeDays > 31) return res.status(400).json({ message: "Voucher history is limited to 31 days" });
        const context = await getActiveCompanyPermissionContext(req);
        const source = await repeatableRead(() => storage.getVouchersByDateRange(context.companyId, startDate, endDate));
        const visible = source.filter((voucher) =>
          keepRoutineVoucher(voucher, req.session.currentRole) &&
          !isInternalHistoricalSupplierCatchup({
            companyId: context.companyId,
            voucherNumber: voucher.voucherNumber,
            description: voucher.description,
            createdAt: voucher.createdAt,
          }) &&
          !isInternalFactoryAdvanceReconciliation({
            companyId: context.companyId,
            id: voucher.id,
            voucherNumber: voucher.voucherNumber,
            voucherDate: voucher.voucherDate,
            description: voucher.description,
          })
        );
        if (visible.length > 5_000) return res.status(413).json({ message: "Voucher history is too large for offline preparation" });
        const rows = visible
          .map((voucher) => ({
            id: voucher.id,
            voucherNumber: voucher.voucherNumber,
            voucherType: voucher.voucherType,
            voucherDate: voucher.voucherDate,
            optional: voucher.optional,
            totalAmount: voucher.totalAmount,
            currency: voucher.currency ?? null,
            locationName: voucher.locationName ?? null,
            createdAt: voucher.createdAt,
          }))
          .sort((left, right) => String(right.voucherDate).localeCompare(String(left.voucherDate)) || String(right.createdAt).localeCompare(String(left.createdAt)) || Number(right.id) - Number(left.id));
        return res.json({
          basisVersion: "offline-voucher-history-v1",
          companyId: context.companyId,
          capturedAt: new Date().toISOString(),
          complete: true,
          scope: { startDate, endDate },
          rows,
        });
      } catch (error) {
        return sendContextError(res, error);
      }
    }
  );

  app.get(
    "/api/offline-reports/account-balances",
    requireAuth,
    requireNonPOS,
    requirePermission("mod_accounting"),
    requirePageAccess("page_accounts"),
    async (req, res) => {
      try {
        if (!onlyQuery(req, [])) return res.status(400).json({ message: "This offline view does not accept filters" });
        const context = await getActiveCompanyPermissionContext(req);
        const result = await repeatableRead(async () => {
          const loaded = await loadAccountListBalances(req, context.companyId);
          const built = buildAccountListEntries(loaded, context.companyId);
          const rows = [...built.accounts, ...built.supplierAccountsList].map((row) => ({
            accountId: row.accountId,
            type: row.type,
            code: row.code ?? "",
            name: row.name ?? "",
            balance: row.balance ?? "0",
            balanceSide: row.balanceSide ?? null,
          }));
          if (rows.length > 10_000) throw new Error("OFFLINE_ACCOUNT_BALANCES_TOO_LARGE");
          return { rows, asOfDate: loaded.effectiveEndDate ?? loaded.asOfDate, allPosted: !loaded.effectiveEndDate };
        });
        return res.json({
          basisVersion: "offline-account-balances-book-v1",
          companyId: context.companyId,
          capturedAt: new Date().toISOString(),
          complete: true,
          ...result,
        });
      } catch (error) {
        return sendContextError(res, error);
      }
    }
  );

  app.get(
    "/api/offline-reports/supplier-balances",
    requireAuth,
    requireNonPOS,
    requirePermission("mod_erp"),
    requirePageAccess("page_suppliers"),
    async (req, res) => {
      try {
        if (!onlyQuery(req, [])) return res.status(400).json({ message: "This offline view does not accept filters" });
        const context = await getActiveCompanyPermissionContext(req);
        const source = await repeatableRead(() => supplierService.stats(context.companyId));
        if (source.length > 10_000) return res.status(413).json({ message: "Supplier balance view is too large" });
        const rows = source.map((row) => ({
          id: row.id,
          code: row.code,
          legalName: row.legalName,
          active: row.active,
          balance: Math.abs(Number(row.balance)),
          balanceSide: Number(row.balance) < 0 ? "Dr" : "Cr",
          balanceBasis: row.balanceBasis,
        }));
        if (rows.some((row) => !Number.isFinite(row.balance)))
          return res.status(409).json({ message: "Supplier balance view is incomplete" });
        return res.json({ basisVersion: "offline-supplier-balances-v1", companyId: context.companyId, capturedAt: new Date().toISOString(), complete: true, rows });
      } catch (error) {
        return sendContextError(res, error);
      }
    }
  );

  app.get(
    "/api/offline-reports/customer-balances",
    requireAuth,
    requireNonPOS,
    requirePermission("mod_erp"),
    requirePageAccess("page_customers"),
    async (req, res) => {
      try {
        if (!onlyQuery(req, [])) return res.status(400).json({ message: "This offline view does not accept filters" });
        const context = await getActiveCompanyPermissionContext(req);
        const source = await repeatableRead(() => customerService.stats(context.companyId));
        if (source.length > 10_000) return res.status(413).json({ message: "Customer balance view is too large" });
        const rows = source.map((row) => ({
          id: row.id,
          code: row.code,
          legalName: row.legalName,
          active: row.active,
          balance: Math.abs(Number(row.balance)),
          balanceSide: row.balanceSide === "Cr" ? "Cr" : "Dr",
          balanceBasis: row.balanceBasis,
        }));
        if (rows.some((row) => !Number.isFinite(row.balance)))
          return res.status(409).json({ message: "Customer balance view is incomplete" });
        return res.json({ basisVersion: "offline-customer-balances-v1", companyId: context.companyId, capturedAt: new Date().toISOString(), complete: true, rows });
      } catch (error) {
        return sendContextError(res, error);
      }
    }
  );

  app.get(
    "/api/offline-reports/ledger-monthly-summary/:accountId",
    requireAuth,
    requireNonPOS,
    requirePermission("mod_accounting"),
    requirePageAccess("page_accounts"),
    async (req, res) => {
      try {
        const accountId = Number(req.params.accountId);
        const startDate = req.query.startDate;
        const endDate = req.query.endDate;
        if (!Number.isSafeInteger(accountId) || accountId <= 0 || !onlyQuery(req, ["startDate", "endDate"]) || !exactDay(startDate) || !exactDay(endDate))
          return res.status(400).json({ message: "An exact full calendar year is required" });
        const year = Number(startDate.slice(0, 4));
        if (startDate !== `${year}-01-01` || endDate !== `${year}-12-31`)
          return res.status(400).json({ message: "An exact full calendar year is required" });
        const context = await getActiveCompanyPermissionContext(req);
        const data = await repeatableRead(() => monthlyProjection(context.companyId, accountId, startDate, endDate));
        if (!data) return res.status(404).json({ message: "Account not found" });
        return res.json({ basisVersion: "offline-ledger-monthly-v1", companyId: context.companyId, capturedAt: new Date().toISOString(), complete: true, scope: { accountId, startDate, endDate }, data });
      } catch (error) {
        return sendContextError(res, error);
      }
    }
  );

  app.get(
    "/api/offline-reports/ledger-period-summary/:accountId/:year/:month",
    requireAuth,
    requireNonPOS,
    requirePermission("mod_accounting"),
    requirePageAccess("page_accounts"),
    async (req, res) => {
      try {
        const accountId = Number(req.params.accountId);
        const year = Number(req.params.year);
        const month = Number(req.params.month);
        const startDate = req.query.startDate;
        const endDate = req.query.endDate;
        const expectedStart = `${year}-${String(month).padStart(2, "0")}-01`;
        const expectedEnd = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
        if (!Number.isSafeInteger(accountId) || accountId <= 0 || !Number.isInteger(year) || year < 2000 || year > 2100 || !Number.isInteger(month) || month < 1 || month > 12 || !onlyQuery(req, ["startDate", "endDate"]) || startDate !== expectedStart || endDate !== expectedEnd)
          return res.status(400).json({ message: "An exact calendar month is required" });
        const context = await getActiveCompanyPermissionContext(req);
        const data = await repeatableRead(() => periodProjection(context.companyId, accountId, year, month, expectedStart, expectedEnd));
        if (!data) return res.status(404).json({ message: "Account not found" });
        return res.json({ basisVersion: "offline-ledger-period-v1", companyId: context.companyId, capturedAt: new Date().toISOString(), complete: true, scope: { accountId, year, month, startDate: expectedStart, endDate: expectedEnd }, data });
      } catch (error) {
        return sendContextError(res, error);
      }
    }
  );

  app.get(
    "/api/offline-reports/pos-daybook",
    requireAuth,
    requirePermission("mod_pos"),
    async (req, res) => {
      try {
        const capture = await repeatableRead(() => posDaybookProjection(req, res));
        if (!capture) return;
        return res.json({
          basisVersion: "offline-pos-daybook-v1",
          companyId: capture.context.companyId,
          capturedAt: new Date().toISOString(),
          complete: true,
          scope: { date: capture.date, locationId: capture.location.id },
          rows: capture.rows,
        });
      } catch (error) {
        return sendContextError(res, error);
      }
    }
  );
}
