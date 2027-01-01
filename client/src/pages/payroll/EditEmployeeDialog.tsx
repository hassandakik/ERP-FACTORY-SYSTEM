import { FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { BriefcaseBusiness, Save } from "lucide-react";
import { EditEmployeeBaleRatesSection } from "./EditEmployeeBaleRatesSection";
import { EditEmployeeSalesBonusSection } from "./EditEmployeeSalesBonusSection";
import { SectionTitle } from "./EditEmployeeSectionTitle";
import { EditEmployeeDetailsFields, type EditEmployeeDialogProps } from "./EditEmployeeDetailsFields";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog } from "@/i18n/catalog/payroll";
export type { EditEmployeeDialogProps } from "./EditEmployeeDetailsFields";

export function EditEmployeeDialog({
  open,
  onOpenChange,
  setEditingEmployee,
  editEmployeeForm,
  editEmployeeMutation,
  detailsLoaded,
  employeeGroups,
  otherCompanies,
  selectedCompany,
  locations,
  allCompanyLocations,
  editBaleRates,
  setEditBaleRates,
  editBalePctRates,
  setEditBalePctRates,
  pctLocations,
}: EditEmployeeDialogProps) {
  const { t } = useModuleTranslation(payrollCatalog);

  return (
    <FormDialog
      open={open}
      onOpenChange={(isOpen) => {
        onOpenChange(isOpen);
        if (!isOpen) setEditingEmployee(null);
      }}
      title={t("payroll.editEmployee")}
      description={t("payroll.updateEmployee")}
      contentTestId="dialog-edit-employee"
      form={editEmployeeForm}
      resetValues={() => editEmployeeForm.getValues()}
      contentClassName="max-h-[92vh] w-[calc(100vw-2rem)] max-w-5xl overflow-y-auto sm:rounded-2xl"
      bodyClassName="gap-5"
      submit={{
        whenInvalid: true,
        disabled: !detailsLoaded,
        label: (
          <>
            <Save className="me-2 h-4 w-4" />
            {t("payroll.save")}
          </>
        ),
        pendingLabel: t("payroll.saving"),
        testId: "button-save-employee",
      }}
      onSubmit={(data) => editEmployeeMutation.mutateAsync(data)}
      otherErrors="caller"
      pending={editEmployeeMutation.isPending}
      cancel={{ label: t("payroll.cancel") }}
    >
      <EditEmployeeDetailsFields editEmployeeForm={editEmployeeForm} />

      <section className="rounded-xl border bg-card p-5 shadow-xs">
        <SectionTitle
          icon={BriefcaseBusiness}
          title={t("payroll.employmentSettings")}
          description={t("payroll.controlPayroll")}
        />

        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
          <FormField
            control={editEmployeeForm.control}
            name="active"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t("payroll.status")}</FormLabel>
                <Select
                  onValueChange={(value) => field.onChange(value === "true")}
                  value={field.value === undefined ? undefined : field.value ? "true" : "false"}
                >
                  <FormControl>
                    <SelectTrigger className="h-10" data-testid="select-edit-active">
                      <SelectValue placeholder={t("payroll.selectStatus")} />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    <SelectItem value="true">{t("payroll.active")}</SelectItem>
                    <SelectItem value="false">{t("payroll.inactive")}</SelectItem>
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={editEmployeeForm.control}
            name="employeeGroupId"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t("payroll.employeeGroup")}</FormLabel>
                <Select onValueChange={field.onChange} value={field.value || "none"}>
                  <FormControl>
                    <SelectTrigger className="h-10" data-testid="select-edit-employee-group">
                      <SelectValue placeholder={t("payroll.noGroup")} />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    <SelectItem value="none">{t("payroll.noGroup")}</SelectItem>
                    {employeeGroups.map((group) => (
                      <SelectItem key={group.id} value={group.id.toString()}>
                        {group.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>
      </section>

      <EditEmployeeSalesBonusSection
        editEmployeeForm={editEmployeeForm}
        otherCompanies={otherCompanies}
        selectedCompany={selectedCompany}
        pctLocations={pctLocations}
      />

      <EditEmployeeBaleRatesSection
        setEditBaleRates={setEditBaleRates}
        editBaleRates={editBaleRates}
        allCompanyLocations={allCompanyLocations}
        locations={locations}
        otherCompanies={otherCompanies}
        selectedCompany={selectedCompany}
        setEditBalePctRates={setEditBalePctRates}
        editBalePctRates={editBalePctRates}
      />
      <p className="hidden text-xs text-muted-foreground sm:block">{t("payroll.changesSavedEmployee")}</p>
    </FormDialog>
  );
}
