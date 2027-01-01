// Extracted from ./CompaniesTabCompaniesTab.tsx
import { useCompaniesTabState, type CompanyFormValues } from "./useCompaniesTabState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsSystemCatalog } from "@/i18n/catalog/settings-system";

export function useCompaniesTabModel() {
  const { t } = useModuleTranslation(settingsSystemCatalog);
  const {
    refetchCompanies,
    isCompaniesError,
    companies,
    companyForm,
    companySearch,
    companyToDelete,
    createCompanyMutation,
    deleteCompanyMutation,
    editingCompany,
    handleEditCompany,
    isCompanyDialogOpen,
    isLoadingCompanies,
    setCompanySearch,
    setCompanyToDelete,
    setDeleteConfirmationCode,
    setForceDeleteWithHistory,
    setShowInactive,
    showInactive,
    deleteConfirmationCode,
    forceDeleteWithHistory,
    setEditingCompany,
    setIsCompanyDialogOpen,
  } = useCompaniesTabState();

  function handleSubmitCompany(data: CompanyFormValues) {
    if (data.companyType !== "properties" && data.parentCompanyId === undefined) {
      companyForm.setError("parentCompanyId", {
        type: "manual",
        message: t("settings-system.chooseAParentCompany"),
      });
      // Refusing the submit keeps the message on the field.
      throw new Error(t("settings-system.chooseAParentCompany"));
    }
    createCompanyMutation.mutate(data);
  }
  return {
    refetchCompanies,
    isCompaniesError,
    companies,
    companyForm,
    companySearch,
    companyToDelete,
    createCompanyMutation,
    deleteCompanyMutation,
    editingCompany,
    handleEditCompany,
    isCompanyDialogOpen,
    isLoadingCompanies,
    setCompanySearch,
    setCompanyToDelete,
    setDeleteConfirmationCode,
    setForceDeleteWithHistory,
    setShowInactive,
    showInactive,
    deleteConfirmationCode,
    forceDeleteWithHistory,
    setEditingCompany,
    setIsCompanyDialogOpen,
    handleSubmitCompany,
  };
}
