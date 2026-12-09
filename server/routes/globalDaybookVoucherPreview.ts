import type { Request, Response } from "express";
import { db } from "../db";
import { storage } from "../storage";
import { canAccess } from "../lib/permissionHelpers";
import { loadUserPermissionMap } from "../services/security/userFeatureOverrideStore";
import { getActiveCompanyPermissionContext } from "../services/security/activeCompanyPermissionContext";
import { withPropertiesRentalTenantNames } from "../services/rental/rentalVoucherTenantRead";
import { runWithGroupCompanyScope } from "../helpers/runWithGroupCompanyScope";
import { CompanyAccessError, isPrivilegedRole, resolveAuthorizedCompanyId } from "../security/companyAccessBoundary";
import { getPartyBalances } from "../services/accounting/balances/ledgerBalanceEngine";
import type { PartyBalanceKind } from "../services/accounting/balances/ledgerBalanceEngineLiveVouchersOf";
import {
  listImmutableStockTransferRevisions,
  resolveTransferIdByVoucher,
} from "../services/immutableStockTransferRevisionLifecycle";
import { loadVoucherRelatedData } from "./vouchers/voucherDetailBatching";
import { sendCanonicalVoucherView } from "./voucher-entries/sendCanonicalVoucherView";
import type { VoucherViewResponder } from "./voucher-entries/loadVoucherViewEntries";

type PreviewEntry = {
  id: number;
  debitAmount?: string;
  creditAmount?: string;
  isStockItem?: boolean;
  stockItemId?: number | null;
  ledgerAccountId?: number | null;
  bankAccountId?: number | null;
  customerId?: number | null;
  employeeId?: number | null;
  supplierId?: number | null;
  factorySupplierId?: number | null;
};
type EntryPayload = PreviewEntry[] | { entries: PreviewEntry[]; purchaseOrder?: { supplierId?: number } | null };
type Reference = { kind: PartyBalanceKind; id: number };
function ref(entry: PreviewEntry): Reference | null {
  const choices = [
    ["ledger", entry.ledgerAccountId],
    ["bank", entry.bankAccountId],
    ["customer", entry.customerId],
    ["employee", entry.employeeId],
    ["supplier", entry.supplierId],
    ["factorySupplier", entry.factorySupplierId],
  ] as const;
  for (const [kind, id] of choices) if (id && id > 0) return { kind, id };
  return null;
}
const key = ({ kind, id }: Reference) => `${kind}:${id}`;
const ledgerRow = (e: PreviewEntry) => !e.isStockItem && !e.stockItemId;
const positive = (value?: string) => Number(value ?? 0) > 0;
const transferTypes = new Set(["Stock Transfer", "StockTransfer", "Transfer"]);

/** Bounded, owner-scoped posted book balances. Never guess an unavailable balance. */
async function loadBookBalances(companyId: number, type: string, entries: PreviewEntry[], poSupplierId?: number) {
  const lines = entries.filter(ledgerRow).slice(0, 100);
  const creditSource = type === "Payment" || type === "Credit Note" || type === "Debit Note";
  const cash = lines.find(
    (e) =>
      (e.ledgerAccountId || e.bankAccountId) &&
      (creditSource
        ? positive(e.creditAmount)
        : type === "Sales" || type === "POS" || type === "Receipt"
          ? positive(e.debitAmount)
          : true)
  );
  const partyRows = lines.filter((e) =>
    type === "Payment" ? positive(e.debitAmount) : type === "Receipt" ? positive(e.creditAmount) : true
  );
  const refs = new Map<PartyBalanceKind, Set<number>>();
  for (const line of [
    ...partyRows,
    ...(cash ? [cash] : []),
    ...(poSupplierId ? [{ id: 0, supplierId: poSupplierId }] : []),
  ]) {
    const r = ref(line);
    if (!r) continue;
    const ids = refs.get(r.kind) ?? new Set<number>();
    ids.add(r.id);
    refs.set(r.kind, ids);
  }
  const values = new Map<string, string>();
  for (const [kind, ids] of refs) {
    try {
      const result = await getPartyBalances(db, { companyId, kind, ids: [...ids], memo: false });
      for (const row of result.parties) if (row.id && !row.deleted) values.set(key({ kind, id: row.id }), row.closing);
    } catch {
      // A missing supplemental balance cannot affect the posted voucher payload.
    }
  }
  const lookup = (e?: PreviewEntry) => {
    const r = e && ref(e);
    return r ? values.get(key(r)) : undefined;
  };
  return {
    cashAccountBalance: lookup(cash) ?? "",
    entryBalances: Object.fromEntries(
      partyRows.flatMap((e) => {
        const value = lookup(e);
        return value == null ? [] : [[e.id, value]];
      })
    ),
    poSupplierBalance: poSupplierId ? (values.get(key({ kind: "supplier", id: poSupplierId })) ?? null) : null,
  };
}

/** Existing global voucher policy verifies the record's owner before entering here.
 * Keep this enhancement narrower than the existing global list: full accounting
 * details and balances require a privileged, active owner-company assignment. */
export async function sendGlobalDaybookVoucherPreview(
  req: Request,
  res: Response,
  voucherId: number,
  ownerId: number,
  userId: string
) {
  await resolveAuthorizedCompanyId(req, ownerId);
  const sessionAccess = await getActiveCompanyPermissionContext(req);
  if (sessionAccess.userId !== userId || !isPrivilegedRole(sessionAccess.role)) {
    throw new CompanyAccessError(403, "Voucher details are not available for this company", "COMPANY_ACCESS_DENIED");
  }
  const [assignments, profile, owner] = await Promise.all([
    storage.getUserCompaniesWithRoles(userId),
    storage.getUser(userId),
    storage.getCompanyById(ownerId),
  ]);
  const role =
    assignments.find((assignment) => assignment.companyId === ownerId)?.role ??
    (sessionAccess.role === "Developer" && assignments.some((assignment) => assignment.role === "Developer")
      ? "Developer"
      : undefined);
  if (
    !profile?.active ||
    !owner?.active ||
    !isPrivilegedRole(role) ||
    profile?.hiddenErpCostFields?.includes("daybook_amounts")
  ) {
    throw new CompanyAccessError(403, "Voucher details are not available for this company", "COMPANY_ACCESS_DENIED");
  }
  const payload = await runWithGroupCompanyScope(ownerId, new Set([ownerId]), async () => {
    const permissions =
      role === "Owner" ? await loadUserPermissionMap(ownerId, role, userId) : new Map<string, boolean>();
    if (!canAccess(role, "mod_accounting", permissions) || !canAccess(role, "page_daybook", permissions)) {
      throw new CompanyAccessError(403, "Voucher details are not available for this company", "COMPANY_ACCESS_DENIED");
    }
    const voucher = await storage.getVoucherById(voucherId);
    if (!voucher || voucher.companyId !== ownerId)
      throw new CompanyAccessError(404, "Voucher not found", "VOUCHER_NOT_FOUND");
    const [displayVoucher] = await withPropertiesRentalTenantNames(ownerId, [voucher]);
    let status = 200;
    const responder: VoucherViewResponder = {
      status(code) {
        status = code;
        return responder;
      },
      json(body) {
        return body;
      },
    };
    const result = await sendCanonicalVoucherView({ id: voucherId, companyId: ownerId, role, userId }, responder);
    if (status !== 200)
      throw new CompanyAccessError(status, "Voucher details unavailable", "VOUCHER_DETAILS_UNAVAILABLE");
    const data = result as EntryPayload;
    const entries = Array.isArray(data) ? data : data.entries;
    const purchaseOrder = Array.isArray(data) ? null : (data.purchaseOrder ?? null);
    const related = transferTypes.has(voucher.voucherType) ? await loadVoucherRelatedData(voucher) : null;
    let revisions: Awaited<ReturnType<typeof listImmutableStockTransferRevisions>> | [] = [];
    let revisionsError = false;
    if (related) {
      try {
        const transferId = await resolveTransferIdByVoucher(ownerId, voucherId);
        if (transferId) revisions = await listImmutableStockTransferRevisions(ownerId, transferId);
      } catch {
        revisionsError = true;
      }
    }
    return {
      voucher: {
        id: voucher.id,
        companyId: ownerId,
        voucherNumber: voucher.voucherNumber,
        voucherType: voucher.voucherType,
        voucherDate: voucher.voucherDate,
        totalAmount: voucher.totalAmount,
        description: displayVoucher.description,
        optional: voucher.optional,
        createdAt: voucher.createdAt,
        locationName: voucher.locationName,
      },
      entries,
      purchaseOrder,
      transferData: related?.transferData ?? null,
      revisions,
      revisionsError,
      ...(await loadBookBalances(ownerId, voucher.voucherType, entries, purchaseOrder?.supplierId)),
    };
  });
  res.setHeader("Cache-Control", "private, no-store");
  return res.json(payload);
}
