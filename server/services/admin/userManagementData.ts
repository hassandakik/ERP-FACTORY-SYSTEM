import { customFinancialFields, canSeeStockCost } from "@shared/customFinancialFields";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { db } from "../../db";
import { storage } from "../../storage";
import { FEATURE_KEYS } from "@shared/schema";
import { assignedType } from "../security/customUserTypes";
import { loadVisibleErpPageKeys } from "../security/personalAccessReads";
import { checkPilotCompany } from "../reportBuilder/report-grant/reportGrant";
import { isReportPilotRole } from "@shared/reportBuilder/pilotRoles";

/** GET /api/my-erp-pages' answer for the session company and role; GET /api/bootstrap reuses it. */
export async function loadMyErpPages(companyId: number, role: string, userId: string) {
  const hiddenErpCostFields = await storage.getErpUserHiddenCostFields(userId);
  if (hasRolePermission(role, "system.admin")) {
    return {
      pageKeys: [...FEATURE_KEYS],
      fullAccess: true,
      hiddenErpCostFields: [],
      ...(await reportBuilderMarker(companyId, role, userId)),
    };
  }
  const visiblePageKeys = await loadVisibleErpPageKeys(companyId, role, userId);
  const assignment = hasRolePermission(role, "company.normal_user") ? await assignedType(db, companyId, userId) : null;
  const customRoutePaths = assignment?.entry.customRoutePaths;
  const pageActionSignatures = assignment?.entry.pageActionSignatures;
  const financialFields = assignment && customFinancialFields(assignment.entry);
  return {
    pageKeys: visiblePageKeys,
    fullAccess: false,
    hiddenErpCostFields:
      financialFields && (!canSeeStockCost(financialFields) || !financialFields.includes("fld_sell_price"))
        ? [...new Set([...hiddenErpCostFields, "stock_rates"])]
        : hiddenErpCostFields,
    ...(financialFields ? { financialFields } : {}),
    ...strictReadMarker(assignment?.entry.strictDataReads),
    ...(customRoutePaths === undefined ? {} : { customRoutePaths }),
    ...(pageActionSignatures === undefined ? {} : { pageActionSignatures }),
  };
}

/** Present only when the user can open the Report Builder here (master switch,
 * per-user permission, unrestricted Admin/Developer role); drives its menu link. */
async function reportBuilderMarker(companyId: number, role: string, userId: string) {
  if (!isReportPilotRole(role)) return {};
  const available = await checkPilotCompany(userId, companyId).catch(() => false);
  return available ? { reportBuilderAvailable: true as const } : {};
}

function strictReadMarker(strict: true | undefined) {
  return strict ? { strictDataReads: true as const } : {};
}
