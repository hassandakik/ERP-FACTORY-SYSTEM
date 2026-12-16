// Extracted from ./CompaniesTabCompaniesTab.tsx
import { useCompaniesTabModel } from "./useCompaniesTabModel";

type TabCompany = ReturnType<typeof useCompaniesTabModel>["companies"][number];

/** Active non-Properties companies other than the one being edited, keeping the current parent selectable. */
export function parentCompanyChoices(companies: TabCompany[], editingCompanyId: number, selectedParentId: number) {
  const activeParentCompanies = companies.filter(
    (company) => company.active && company.companyType !== "properties" && Number(company.id) !== editingCompanyId
  );
  const selectedParentCompany = companies.find((company) => Number(company.id) === selectedParentId);
  return selectedParentCompany && !activeParentCompanies.some((company) => Number(company.id) === selectedParentId)
    ? [selectedParentCompany, ...activeParentCompanies]
    : activeParentCompanies;
}
