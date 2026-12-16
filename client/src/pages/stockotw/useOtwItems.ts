import { erpEndpoints } from "@/lib/api/erpEndpoints";
import { useQuery } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { expandStockOtwWirePayload, type StockItem, type StockOtwWirePayload } from "@/lib/stockOtwWirePayload";
// Single bulk query replaces the N-per-container useQueries fan-out
export function useOtwItems(selectedCompany: ReturnType<typeof useCompany>["selectedCompany"]) {
  return useQuery<StockOtwWirePayload, Error, StockItem[]>({
    // Request the dictionary-compressed contract explicitly. Production data
    // has thousands of item/container pairs, so even the older flat compact
    // profile can exceed the operational response budget.
    queryKey: companyQueryKey(erpEndpoints.otwItems, selectedCompany?.id),
    select: expandStockOtwWirePayload,
    enabled: !!selectedCompany?.id,
  });
}
