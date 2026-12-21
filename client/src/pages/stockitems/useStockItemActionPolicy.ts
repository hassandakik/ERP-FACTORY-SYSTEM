import { useQuery } from "@tanstack/react-query";
import { erpPageAccessQueryOptions } from "@/app/erpAccessQuery";
import type { ErpFeatureAccess } from "@/app/erpAccess";
import { STOCK_TEMPLATE_EXPORT } from "@shared/customPageActions";
import type { ExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";

export function useStockItemActionPolicy(companyId: number | undefined, role: string | null | undefined) {
  const { data } = useQuery<ErpFeatureAccess>(erpPageAccessQueryOptions(companyId, role === "Normal User"));
  return stockItemActionPolicy(role === "Normal User" ? data?.pageActionSignatures : undefined);
}

export function stockItemActionPolicy(keys: readonly string[] | undefined) {
  if (keys === undefined) return undefined;
  return {
    create: keys.includes("POST /api/stock-items"),
    edit: keys.includes("PATCH /api/stock-items/:id"),
    delete: keys.includes("DELETE /api/stock-items/:id"),
    template: keys.includes(STOCK_TEMPLATE_EXPORT),
  };
}
export type StockItemActionPolicy = NonNullable<ReturnType<typeof stockItemActionPolicy>>;

/** Preserve existing role restrictions; never use this UI hint to grant access. */
export function restrictStockRecordChanges(base: ExistingRecordChangeAccess, allowed: boolean | undefined) {
  if (allowed !== false) return base;
  return { ...base, allowed: false, reason: base.reason ?? "Your user type does not allow this operation." };
}
