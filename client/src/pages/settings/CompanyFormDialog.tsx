import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormCheckboxField, FormTextField } from "@/components/form-dialog/FormDialogFields";
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ParentCreditAccountSelect } from "./ParentCreditAccountSelect";
import { CompaniesTabSection } from "./useCompaniesTabState";
import { CompanyTypeField } from "./CompanyTypeField";
import { PartnerNameFields } from "./PartnerNameFields";
import type { useCompaniesTabModel } from "./useCompaniesTabModel";
import { parentCompanyChoices } from "./parentCompanyChoices";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsSystemCatalog } from "@/i18n/catalog/settings-system";

type CompaniesTabModel = ReturnType<typeof useCompaniesTabModel>;

/** Parent of the company, or Standalone; the choice is never made for the user. */
function ParentCompanyField({
  companyForm,
  companies,
  editingCompany,
}: Pick<CompaniesTabModel, "companyForm" | "companies" | "editingCompany">) {
  const { t } = useModuleTranslation(settingsSystemCatalog);
  const parentCompanyOptions = parentCompanyChoices(
    companies,
    Number(editingCompany?.id ?? 0),
    Number(companyForm.watch("parentCompanyId"))
  );
  return (
    <FormField
      control={companyForm.control}
      name="parentCompanyId"
      render={({ field }) => (
        <FormItem>
          <FormLabel>{t("settings-system.parentCompanyStandalone")}</FormLabel>
          <Select
            value={field.value === undefined ? undefined : field.value === null ? "none" : String(field.value)}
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
                  {company.name} ({company.code}){!company.active ? ` ${t("settings-system.inactive")}` : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">{t("settings-system.childCompaniesInheritParent")}</p>
          <FormMessage />
        </FormItem>
      )}
    />
  );
}

/** Account that carries the parent's credit; only an existing company has one. */
function ParentCreditSection({ company }: { company: NonNullable<CompaniesTabModel["editingCompany"]> }) {
  const { t } = useModuleTranslation(settingsSystemCatalog);
  return (
    <div className="border-t pt-4">
      <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-2">
        {t("settings-system.parentCreditAccount")}
      </p>
      <ParentCreditAccountSelect company={company} />
    </div>
  );
}

/** Creates a company or edits one. */
export function CompanyFormDialog({
  open,
  onClose,
  companyForm,
  companies,
  editingCompany,
  pending,
  onSubmit,
}: Pick<CompaniesTabModel, "companyForm" | "companies" | "editingCompany"> & {
  open: boolean;
  onClose: () => void;
  pending: boolean;
  onSubmit: CompaniesTabModel["handleSubmitCompany"];
}) {
  const { t } = useModuleTranslation(settingsSystemCatalog);
  return (
    <FormDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      form={companyForm}
      confirmDiscard={false}
      onSubmit={onSubmit}
      otherErrors="caller"
      pending={pending}
      title={editingCompany ? t("settings-system.editCompany") : t("settings-system.createNewCompany")}
      contentClassName="max-w-md"
      cancel={{ label: t("settings-system.cancel"), testId: "button-cancel-company" }}
      submit={{
        label: t("settings-system.save"),
        pendingLabel: t("settings-system.saving"),
        testId: "button-save-company",
      }}
    >
      <FormTextField
        control={companyForm.control}
        name="name"
        label={t("settings-system.companyName")}
        inputProps={{ placeholder: t("settings-system.abcTextilesInc") }}
        testId="input-company-name"
      />
      <FormTextField
        control={companyForm.control}
        name="code"
        label={t("settings-system.companyCode")}
        inputProps={{ placeholder: "ABC" }}
        testId="input-company-code"
      />
      <CompanyTypeField companyForm={companyForm} />
      <CompaniesTabSection companyForm={companyForm} />
      <PartnerNameFields companyForm={companyForm} />
      {companyForm.watch("displayCurrency") === "ZMW" && (
        <p className="text-xs text-muted-foreground" data-testid="zambia-zmw-currency-note">
          {t("settings-system.kwachaPricingUsesA")}
        </p>
      )}
      <FormCheckboxField
        control={companyForm.control}
        name="active"
        label={t("settings-system.active")}
        testId="checkbox-company-active"
      />
      {companyForm.watch("companyType") !== "properties" && (
        <ParentCompanyField companyForm={companyForm} companies={companies} editingCompany={editingCompany} />
      )}
      {editingCompany && <ParentCreditSection company={editingCompany} />}
    </FormDialog>
  );
}
