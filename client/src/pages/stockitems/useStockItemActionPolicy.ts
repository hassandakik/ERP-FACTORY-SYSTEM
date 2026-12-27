import { stockItemsText } from "@/i18n/catalog/stock-items";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { useQuery } from "@tanstack/react-query";
import { erpPageAccessQueryOptions } from "@/app/erpAccessQuery";
import type { ErpFeatureAccess } from "@/app/erpAccess";
import { canSeeStockCost } from "@shared/customFinancialFields";
import { STOCK_TEMPLATE_EXPORT } from "@shared/customPageActions";
import type { ExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";

export function useStockItemActionPolicy(companyId: number | undefined, role: string | null | undefined) {
  const normalUser = hasRolePermission(role, "company.normal_user");
  const { data } = useQuery<ErpFeatureAccess>(erpPageAccessQueryOptions(companyId, normalUser));
  return normalUser ? stockItemActionPolicy(data?.pageActionSignatures, data?.financialFields) : undefined;
}

export function stockItemActionPolicy(keys: readonly string[] | undefined, fields?: readonly string[]) {
  if (keys === undefined && fields === undefined) return undefined;
  const selected = keys ?? [];
  const mayWrite = fields === undefined || (canSeeStockCost(fields) && fields.includes("fld_sell_price"));
  return {
    create: mayWrite && selected.includes("POST /api/stock-items"),
    edit: mayWrite && selected.includes("PATCH /api/stock-items/:id"),
    delete: selected.includes("DELETE /api/stock-items/:id"),
    template: selected.includes(STOCK_TEMPLATE_EXPORT),
  };
}
export type StockItemActionPolicy = NonNullable<ReturnType<typeof stockItemActionPolicy>>;

/** Preserve existing role restrictions; never use this UI hint to grant access. */
export function restrictStockRecordChanges(base: ExistingRecordChangeAccess, allowed: boolean | undefined) {
  if (allowed !== false) return base;
  return { ...base, allowed: false, reason: base.reason ?? stockItemsText("stock-items.userTypeNotAllowed") };
}
