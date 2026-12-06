import { useQuery, useQueryClient } from "@tanstack/react-query";
import { erpPageAccessQueryOptions } from "@/app/erpAccessQuery";

type CostAccess = { hiddenErpCostFields?: string[] };

function amountsVisible(access: { status: string; data?: CostAccess } | undefined): boolean {
  const hidden = access?.data?.hiddenErpCostFields;
  return access?.status === "success" && Array.isArray(hidden) && !hidden.includes("daybook_amounts");
}

export function useDaybookAmountAccess(companyId: number | undefined) {
  const client = useQueryClient();
  const options = erpPageAccessQueryOptions(companyId, true);
  const access = useQuery<CostAccess>(options);
  return {
    showAmounts: amountsVisible(access),
    // Export data can finish loading after an access change. Read the current
    // company-scoped permission state at each action boundary.
    canExportAmounts: () => amountsVisible(client.getQueryState<CostAccess>(options.queryKey)),
  };
}
