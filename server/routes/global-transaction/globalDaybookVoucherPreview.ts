import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { Request, Response } from "express";
import { storage } from "../../storage";
import { canAccess } from "../../lib/permissionHelpers";
import { loadUserPermissionMap } from "../../services/security/userFeatureOverrideStore";
import { getActiveCompanyPermissionContext } from "../../services/security/activeCompanyPermissionContext";
import { withPropertiesRentalTenantNames } from "../../services/rental/rentalVoucherTenantRead";
import { runWithGroupCompanyScope } from "../../helpers/runWithGroupCompanyScope";
import { CompanyAccessError, isPrivilegedRole, resolveAuthorizedCompanyId } from "../../security/companyAccessBoundary";
import {
  loadVoucherPreviewBookBalances,
  type PreviewEntry,
} from "../../services/accounting/balances/loadVoucherPreviewBookBalances";
import {
  listImmutableStockTransferRevisions,
  resolveTransferIdByVoucher,
} from "../../services/immutable-stock-transfer-revision-lifecycle/immutableStockTransferRevisionLifecycle";
import { loadVoucherRelatedData } from "../../services/vouchers/voucherDetailBatching";
import { companyRules } from "../../services/company-rules/companyRuleRegistry";
import { showVoucherNoteItems } from "@shared/voucherNoteItems";
import { loadVoucherNoteItems } from "../../services/inventory/loadVoucherNoteItems";
import { sendCanonicalVoucherView } from "../voucher-entries/sendCanonicalVoucherView";
import type { VoucherViewResponder } from "../voucher-entries/loadVoucherViewEntries";

type EntryPayload = PreviewEntry[] | { entries: PreviewEntry[]; purchaseOrder?: { supplierId?: number } | null };
const transferTypes = new Set(["Stock Transfer", "StockTransfer", "Transfer"]);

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
    (hasRolePermission(sessionAccess.role, "system.developer") &&
    assignments.some((assignment) => hasRolePermission(assignment.role, "system.developer"))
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
    const permissions = hasRolePermission(role, "company.owner")
      ? await loadUserPermissionMap(ownerId, role, userId)
      : new Map<string, boolean>();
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
    const purchaseOrder = readPurchaseOrder(data);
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
      noteItems: showVoucherNoteItems({ specialRules: companyRules(ownerId) }, voucher.voucherType)
        ? await loadVoucherNoteItems(ownerId, voucherId)
        : undefined,
      purchaseOrder,
      transferData: related?.transferData ?? null,
      revisions,
      revisionsError,
      ...(await loadVoucherPreviewBookBalances(ownerId, voucher.voucherType, entries, purchaseOrder?.supplierId)),
    };
  });
  res.setHeader("Cache-Control", "private, no-store");
  return res.json(payload);
}

function readPurchaseOrder(data: EntryPayload) {
  return Array.isArray(data) ? null : (data.purchaseOrder ?? null);
}
