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

type TabCompany = ReturnType<typeof useCompaniesTabModel>["companies"][number];

/** Active non-Properties companies other than the one being edited, keeping the current parent selectable. */
function parentCompanyChoices(companies: TabCompany[], editingCompanyId: number, selectedParentId: number) {
  const activeParentCompanies = companies.filter(
    (company) => company.active && company.companyType !== "properties" && Number(company.id) !== editingCompanyId
  );
  const selectedParentCompany = companies.find((company) => Number(company.id) === selectedParentId);
  return selectedParentCompany && !activeParentCompanies.some((company) => Number(company.id) === selectedParentId)
    ? [selectedParentCompany, ...activeParentCompanies]
    : activeParentCompanies;
}

export function CompaniesTab() {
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
            Company Management
          </SectionHeading>
          <p className="text-sm text-muted-foreground mt-0.5">
            {companies.filter((company) => company.active).length} active companies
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
              Add Company
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>{editingCompany ? "Edit Company" : "Create New Company"}</DialogTitle>
            </DialogHeader>
            <Form {...companyForm}>
              <form
                onSubmit={voidAsync(companyForm.handleSubmit(handleSubmitCompany))}
                className="space-y-4"
                noValidate
              >
                <FormField
                  control={companyForm.control}
                  name="name"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Company Name *</FormLabel>
                      <FormControl>
                        <Input {...field} placeholder="ABC Textiles Inc." data-testid="input-company-name" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={companyForm.control}
                  name="code"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Company Code *</FormLabel>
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
                    Kwacha pricing uses a USD accounting base. After saving, set the company's daily USD/ZMW rate in
                    Exchange Rates before entering ZMW transactions. In Company Timezone, select Africa/Lusaka for
                    Zambia's correct business day. Existing voucher balances are not converted.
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
                      <FormLabel className="mt-0!">Active</FormLabel>
                    </FormItem>
                  )}
                />
                {selectedCompanyType !== "properties" && (
                  <FormField
                    control={companyForm.control}
                    name="parentCompanyId"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Parent Company / Standalone *</FormLabel>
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
                              <SelectValue placeholder="Choose parent or standalone" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            <SelectItem value="none">Standalone / No Parent</SelectItem>
                            {parentCompanyOptions.map((company) => (
                              <SelectItem key={company.id} value={String(company.id)} disabled={!company.active}>
                                {company.name} ({company.code}){!company.active ? " — inactive" : ""}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <p className="text-xs text-muted-foreground">
                          Child companies inherit parent suppliers for PO Import and use this relationship for
                          parent-side intercompany accounting. Choose Standalone only when the company truly has no
                          accounting parent.
                        </p>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                )}
                {editingCompany && (
                  <div className="border-t pt-4">
                    <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-2">
                      Parent Credit Account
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
                    Cancel
                  </Button>
                  <Button type="submit" disabled={createCompanyMutation.isPending} data-testid="button-save-company">
                    {createCompanyMutation.isPending ? "Saving..." : "Save"}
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
            placeholder="Search companies…"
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
          Show inactive ({companies.filter((company) => !company.active).length})
        </label>
      </div>
      {isLoadingCompanies ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-36 rounded-md border bg-muted/30 animate-pulse" />
          ))}
        </div>
      ) : isCompaniesError && companies.length === 0 ? (
        <ErrorState onAction={() => void refetchCompanies()} actionLabel="Try again" className="py-20" />
      ) : companies.length === 0 ? (
        <EmptyState
          icon={Building2}
          title="No companies yet"
          description='Click "Add Company" above to create your first one.'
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
