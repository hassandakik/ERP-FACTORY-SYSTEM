// Extracted from ./CompaniesTab.tsx to keep that module under the source-size cap.
import { Building2, Plus } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState } from "@/components/ui/page-state";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { SearchField } from "@/components/ui/search-field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { ParentCreditAccountSelect } from "./ParentCreditAccountSelect";
import { CompaniesTabAlertDialogSection, CompaniesTabSection } from "./useCompaniesTabState";
import { CompanyTypeField } from "./CompanyTypeField";
import { useCompaniesTabModel } from "./useCompaniesTabModel";
import { renderCompanyCards } from "./renderCompanyCards";
import { SectionHeading } from "@/components/ui/section-heading";
import { voidAsync } from "@/lib/voidAsync";
import { parentCompanyChoices } from "./parentCompanyChoices";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsSystemCatalog } from "@/i18n/catalog/settings-system";

/** Name of the company being created or edited. */
function CompanyNameField({ companyForm }: Pick<ReturnType<typeof useCompaniesTabModel>, "companyForm">) {
  const { t } = useModuleTranslation(settingsSystemCatalog);
  return (
    <FormField
      control={companyForm.control}
      name="name"
      render={({ field }) => (
        <FormItem>
          <FormLabel>{t("settings-system.companyName")}</FormLabel>
          <FormControl>
            <Input {...field} placeholder={t("settings-system.abcTextilesInc")} data-testid="input-company-name" />
          </FormControl>
          <FormMessage />
        </FormItem>
      )}
    />
  );
}

export function CompaniesTab() {
  const { t } = useModuleTranslation(settingsSystemCatalog);
  const tabModel = useCompaniesTabModel();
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
    handleSubmitCompany,
  } = tabModel;

  const selectedCompanyType = companyForm.watch("companyType");
  const selectedDisplayCurrency = companyForm.watch("displayCurrency");
  const selectedParentCompanyId = companyForm.watch("parentCompanyId");
  const parentCompanyOptions = parentCompanyChoices(
    companies,
    Number(editingCompany?.id ?? 0),
    Number(selectedParentCompanyId)
  );

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <SectionHeading>
            <Building2 className="h-6 w-6" />
            {t("settings-system.companyManagement")}
          </SectionHeading>
          <p className="text-sm text-muted-foreground mt-0.5">
            {companies.filter((company) => company.active).length} {t("settings-system.activeCompanies")}
          </p>
        </div>
        <Dialog
          open={isCompanyDialogOpen}
          onOpenChange={(open) => {
            setIsCompanyDialogOpen(open);
            if (!open) {
              setEditingCompany(null);
              companyForm.reset({
                name: "",
                code: "",
                companyType: "erp",
                active: true,
                baseCurrency: "USD",
                displayCurrency: "none",
                parentCompanyId: undefined,
              });
            }
          }}
        >
          <DialogTrigger asChild>
            <Button
              onClick={() => {
                setEditingCompany(null);
                companyForm.reset({
                  name: "",
                  code: "",
                  companyType: "erp",
                  active: true,
                  baseCurrency: "USD",
                  displayCurrency: "none",
                  parentCompanyId: undefined,
                });
              }}
              data-testid="button-add-company"
            >
              <Plus className="h-4 w-4 me-2" />
              {t("settings-system.addCompany")}
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>
                {editingCompany ? t("settings-system.editCompany") : t("settings-system.createNewCompany")}
              </DialogTitle>
            </DialogHeader>
            <Form {...companyForm}>
              <form
                onSubmit={voidAsync(companyForm.handleSubmit(handleSubmitCompany))}
                className="space-y-4"
                noValidate
              >
                <CompanyNameField companyForm={companyForm} />
                <FormField
                  control={companyForm.control}
                  name="code"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t("settings-system.companyCode")}</FormLabel>
                      <FormControl>
                        <Input {...field} placeholder="ABC" data-testid="input-company-code" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <CompanyTypeField companyForm={companyForm} />
                <CompaniesTabSection companyForm={companyForm} />
                {selectedDisplayCurrency === "ZMW" && (
                  <p className="text-xs text-muted-foreground" data-testid="zambia-zmw-currency-note">
                    {t("settings-system.kwachaPricingUsesA")}
                  </p>
                )}
                <FormField
                  control={companyForm.control}
                  name="active"
                  render={({ field }) => (
                    <FormItem className="flex items-center gap-2 space-y-0">
                      <FormControl>
                        <Checkbox
                          checked={field.value}
                          onCheckedChange={field.onChange}
                          data-testid="checkbox-company-active"
                        />
                      </FormControl>
                      <FormLabel className="mt-0!">{t("settings-system.active")}</FormLabel>
                    </FormItem>
                  )}
                />
                {selectedCompanyType !== "properties" && (
                  <FormField
                    control={companyForm.control}
                    name="parentCompanyId"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{t("settings-system.parentCompanyStandalone")}</FormLabel>
                        <Select
                          value={
                            field.value === undefined ? undefined : field.value === null ? "none" : String(field.value)
                          }
                          onValueChange={(value) => {
                            field.onChange(value === "none" ? null : Number(value));
                            companyForm.clearErrors("parentCompanyId");
                          }}
                        >
                          <FormControl>
                            <SelectTrigger data-testid="select-parent-company">
                              <SelectValue placeholder={t("settings-system.chooseParentOrStandalone")} />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            <SelectItem value="none">{t("settings-system.standaloneNoParent")}</SelectItem>
                            {parentCompanyOptions.map((company) => (
                              <SelectItem key={company.id} value={String(company.id)} disabled={!company.active}>
                                {company.name} ({company.code})
                                {!company.active ? ` ${t("settings-system.inactive")}` : ""}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <p className="text-xs text-muted-foreground">
                          {t("settings-system.childCompaniesInheritParent")}
                        </p>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                )}
                {editingCompany && (
                  <div className="border-t pt-4">
                    <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-2">
                      {t("settings-system.parentCreditAccount")}
                    </p>
                    <ParentCreditAccountSelect company={editingCompany} />
                  </div>
                )}
                <div className="flex gap-2 justify-end border-t pt-4">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setIsCompanyDialogOpen(false);
                      setEditingCompany(null);
                    }}
                    disabled={createCompanyMutation.isPending}
                    data-testid="button-cancel-company"
                  >
                    {t("settings-system.cancel")}
                  </Button>
                  <Button type="submit" disabled={createCompanyMutation.isPending} data-testid="button-save-company">
                    {createCompanyMutation.isPending ? t("settings-system.saving") : t("settings-system.save")}
                  </Button>
                </div>
              </form>
            </Form>
          </DialogContent>
        </Dialog>
      </div>
      <div className="flex flex-wrap items-center gap-4">
        {companies.length > 3 && (
          <SearchField
            placeholder={t("settings-system.searchCompanies")}
            value={companySearch}
            onValueChange={setCompanySearch}
            wrapperClassName="max-w-xs"
            data-testid="input-company-search"
          />
        )}

        <label className="flex cursor-pointer items-center gap-2 text-sm text-muted-foreground">
          <Checkbox
            checked={showInactive}
            onCheckedChange={(checked) => setShowInactive(checked === true)}
            data-testid="checkbox-show-inactive-companies"
          />
          {t("settings-system.showInactiveCount", { count: companies.filter((company) => !company.active).length })}
        </label>
      </div>
      {isLoadingCompanies ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-36 rounded-md border bg-muted/30 animate-pulse" />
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
        (() => {
          return renderCompanyCards({
            companySearch,
            companies,
            showInactive,
            handleEditCompany,
            setCompanyToDelete,
            setDeleteConfirmationCode,
            setForceDeleteWithHistory,
          });
        })()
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
