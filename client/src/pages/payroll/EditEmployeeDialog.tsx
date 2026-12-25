import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { BriefcaseBusiness, Save } from "lucide-react";
import { EditEmployeeBaleRatesSection } from "./EditEmployeeBaleRatesSection";
import { EditEmployeeSalesBonusSection } from "./EditEmployeeSalesBonusSection";
import { SectionTitle } from "./EditEmployeeSectionTitle";
import { EditEmployeeDetailsFields, type EditEmployeeDialogProps } from "./EditEmployeeDetailsFields";
import { voidAsync } from "@/lib/voidAsync";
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
  const closeDialog = () => {
    onOpenChange(false);
    setEditingEmployee(null);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(isOpen) => {
        onOpenChange(isOpen);
        if (!isOpen) setEditingEmployee(null);
      }}
    >
      <DialogContent
        className="max-h-[92vh] w-[calc(100vw-2rem)] max-w-5xl gap-0 overflow-hidden p-0 sm:rounded-2xl"
        data-testid="dialog-edit-employee"
      >
        <DialogHeader className="border-b bg-muted/20 px-6 py-5 pe-14 text-start">
          <DialogTitle className="text-xl font-semibold tracking-tight">{t("payroll.editEmployee")}</DialogTitle>
          <DialogDescription>{t("payroll.updateEmployee")}</DialogDescription>
        </DialogHeader>

        <Form {...editEmployeeForm}>
          <form
            noValidate
            onSubmit={voidAsync(editEmployeeForm.handleSubmit((data) => editEmployeeMutation.mutate(data)))}
            className="flex max-h-[calc(92vh-94px)] flex-col"
          >
            <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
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
            </div>

            <div className="flex shrink-0 items-center justify-between gap-3 border-t bg-background/95 px-6 py-4 backdrop-blur-sm">
              <p className="hidden text-xs text-muted-foreground sm:block">{t("payroll.changesSavedEmployee")}</p>
              <div className="ms-auto flex items-center gap-2">
                <Button type="button" variant="outline" onClick={closeDialog} disabled={editEmployeeMutation.isPending}>
                  {t("payroll.cancel")}
                </Button>
                <Button
                  type="submit"
                  disabled={editEmployeeMutation.isPending || !detailsLoaded}
                  data-testid="button-save-employee"
                >
                  <Save className="me-2 h-4 w-4" />
                  {editEmployeeMutation.isPending ? t("payroll.saving") : t("payroll.save")}
                </Button>
              </div>
            </div>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
