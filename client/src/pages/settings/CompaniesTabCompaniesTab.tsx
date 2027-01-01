// Extracted from ./CompaniesTab.tsx to keep that module under the source-size cap.
import { Building2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState } from "@/components/ui/page-state";
import { CompaniesTabAlertDialogSection } from "./useCompaniesTabState";
import { useCompaniesTabModel } from "./useCompaniesTabModel";
import { CompanyDirectory } from "./CompanyDirectory";
import { SectionHeading } from "@/components/ui/section-heading";
import { BLANK_COMPANY } from "./useCompaniesTabData";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsSystemCatalog } from "@/i18n/catalog/settings-system";
import { CompanyFormDialog } from "./CompanyFormDialog";

export function CompaniesTab() {
  const { t } = useModuleTranslation(settingsSystemCatalog);
  const tabModel = useCompaniesTabModel();
  const {
    refetchCompanies,
    isCompaniesError,
    companies,
    companyForm,
    companyToDelete,
    createCompanyMutation,
    deleteCompanyMutation,
    editingCompany,
    isCompanyDialogOpen,
    isLoadingCompanies,
    setCompanyToDelete,
    setDeleteConfirmationCode,
    setForceDeleteWithHistory,
    deleteConfirmationCode,
    forceDeleteWithHistory,
    setEditingCompany,
    setIsCompanyDialogOpen,
    handleSubmitCompany,
  } = tabModel;

  const closeCompanyDialog = () => {
    setIsCompanyDialogOpen(false);
    setEditingCompany(null);
    companyForm.reset(BLANK_COMPANY);
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <SectionHeading>
            <Building2 className="h-6 w-6" />
            {t("settings-system.companyManagement")}
          </SectionHeading>
        </div>
        <Button
          onClick={() => {
            setEditingCompany(null);
            companyForm.reset(BLANK_COMPANY);
            setIsCompanyDialogOpen(true);
          }}
          data-testid="button-add-company"
        >
          <Plus className="h-4 w-4 me-2" />
          {t("settings-system.addCompany")}
        </Button>
        <CompanyFormDialog
          open={isCompanyDialogOpen}
          onClose={closeCompanyDialog}
          companyForm={companyForm}
          companies={companies}
          editingCompany={editingCompany}
          pending={createCompanyMutation.isPending}
          onSubmit={handleSubmitCompany}
        />
      </div>
      {isLoadingCompanies ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-16 rounded-lg border bg-muted/30 animate-pulse" />
          ))}
        </div>
      ) : isCompaniesError && companies.length === 0 ? (
        <ErrorState
          onAction={() => void refetchCompanies()}
          actionLabel={t("settings-system.tryAgain2")}
          className="py-20"
        />
      ) : companies.length === 0 ? (
        <EmptyState
          icon={Building2}
          title={t("settings-system.noCompaniesYet")}
          description={t("settings-system.clickAddCompanyAbove")}
          className="py-20"
        />
      ) : (
        <CompanyDirectory model={tabModel} />
      )}

      <CompaniesTabAlertDialogSection
        companyToDelete={companyToDelete}
        deleteCompanyMutation={deleteCompanyMutation}
        deleteConfirmationCode={deleteConfirmationCode}
        forceDeleteWithHistory={forceDeleteWithHistory}
        setCompanyToDelete={setCompanyToDelete}
        setDeleteConfirmationCode={setDeleteConfirmationCode}
        setForceDeleteWithHistory={setForceDeleteWithHistory}
      />
    </div>
  );
}
