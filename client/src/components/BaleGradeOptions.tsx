import { useQuery } from "@tanstack/react-query";
import { baleGrades, balePrefix } from "@shared/baleArticleCodes";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { API } from "@/lib/api/endpoints";
import { SelectItem } from "@/components/ui/select";

export function BaleGradeOptions() {
  const { selectedCompany } = useCompany();
  const { data } = useQuery<{ baleArticlePrefix?: string }>({
    queryKey: companyQueryKey(API.factory.settings.path, selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
  });
  const base = balePrefix(selectedCompany?.name, data?.baleArticlePrefix);
  return (
    <>
      {baleGrades(base).map(({ value, prefix }) => (
        <SelectItem key={value} value={value}>{value} ({prefix}...)</SelectItem>
      ))}
    </>
  );
}
