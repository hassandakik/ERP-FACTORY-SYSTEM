// Extracted from ./CompaniesTabCompaniesTab.tsx
import { useCompaniesTabState, type CompanyFormValues } from "./useCompaniesTabState";

export function useCompaniesTabPart1() {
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
        message: "Choose a parent company or explicitly select Standalone / No Parent.",
      });
      return;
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
