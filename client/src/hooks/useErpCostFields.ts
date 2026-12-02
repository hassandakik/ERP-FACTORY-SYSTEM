import { useQuery } from "@tanstack/react-query";
import { erpPageAccessQueryOptions } from "@/app/erpAccessQuery";
import { useCompany } from "@/contexts/CompanyContext";

/** Only a resolved grant for the selected company can authorize an export of costs. */
export function useErpCostFields(): string[] | undefined {
  const { selectedCompany, isCheckingCompanySession } = useCompany();
  const access = useQuery<{ hiddenErpCostFields?: string[] }>(erpPageAccessQueryOptions(selectedCompany?.id, true));
  const fields = access.data?.hiddenErpCostFields;
  if (
    !selectedCompany ||
    isCheckingCompanySession ||
    !access.isSuccess ||
    access.isFetching ||
    access.isPlaceholderData ||
    !Array.isArray(fields) ||
    fields.some((field) => typeof field !== "string")
  )
    return undefined;
  return fields;
}
