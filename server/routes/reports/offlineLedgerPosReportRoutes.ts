import type { Express, Response } from "express";
import { requireAuth, requireNonPOS } from "../../auth";
import { getErrorMessage } from "../../lib/httpHandlers";
import { requirePageAccess, requirePermission } from "../../lib/permissionMiddleware";
import { ActiveCompanyPermissionContextError, getActiveCompanyPermissionContext } from "../../services/security/activeCompanyPermissionContext";
import { storage } from "../../storage";
import { loadAccountListBalances } from "../accounts/loadAccountListBalances";
import { buildAccountListEntries } from "../accounts/buildAccountListEntries";
import { supplierService } from "../suppliers/supplierService";
import { customerService } from "../customers/customerService";
import { keepRoutineVoucher } from "../../services/accounting/operationalCorrectionVisibility";
import {
    isInternalFactoryAdvanceReconciliation,
    isInternalHistoricalSupplierCatchup,
} from "../../services/accounting/internalHistoricalSupplierRoutineVisibility";
import { exactDay, onlyQuery, repeatableRead, monthlyProjection, periodProjection, posDaybookProjection } from "./offlineReportProjection";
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
          balanceBasis: "ledger",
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
