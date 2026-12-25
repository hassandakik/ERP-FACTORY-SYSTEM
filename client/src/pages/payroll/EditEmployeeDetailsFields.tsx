import { SalaryCurrencySelector } from "./SalaryCurrencySelector";
// Extracted from ./EditEmployeeDialog.tsx
import type { Dispatch, SetStateAction } from "react";
import type { UseFormReturn } from "react-hook-form";
import type { Employee } from "@shared/schema";
import type { useCompany } from "@/contexts/CompanyContext";
import type { Company } from "@/contexts/useCompanySelectionState";
import type {
  BalePctRateDraft,
  BaleRateDraft,
  PayrollCompanyLocation,
  PayrollLocation,
  PayrollMutation,
} from "./payrollContracts";
import type { EmployeeFormData } from "./payrollSchemas";
import type { EmployeeGroup } from "./payrollTypes";
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { UserRound } from "lucide-react";
import { SectionTitle } from "./EditEmployeeSectionTitle";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog } from "@/i18n/catalog/payroll";

export interface EditEmployeeDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  setEditingEmployee: (employee: Employee | null) => void;
  editEmployeeForm: UseFormReturn<EmployeeFormData>;
  editEmployeeMutation: PayrollMutation<EmployeeFormData>;
  /** False until the group and both rate lists have arrived; saving replaces them. */
  detailsLoaded: boolean;
  employeeGroups: EmployeeGroup[];
  otherCompanies: Company[];
  selectedCompany: ReturnType<typeof useCompany>["selectedCompany"];
  locations: PayrollLocation[];
  allCompanyLocations: PayrollCompanyLocation[];
  editBaleRates: BaleRateDraft[];
  setEditBaleRates: Dispatch<SetStateAction<BaleRateDraft[]>>;
  editBalePctRates: BalePctRateDraft[];
  setEditBalePctRates: Dispatch<SetStateAction<BalePctRateDraft[]>>;
  pctLocations: PayrollLocation[];
}

export function EditEmployeeDetailsFields({
  editEmployeeForm,
}: {
  editEmployeeForm: EditEmployeeDialogProps["editEmployeeForm"];
}) {
  const { t, tNode } = useModuleTranslation(payrollCatalog);
  return (
    <section className="rounded-xl border bg-card p-5 shadow-xs">
      <EmployeeDetailsSection />

      <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        <FormField
          control={editEmployeeForm.control}
          name="firstName"
          render={({ field }) => (
            <FormItem className="xl:col-span-2">
              <FormLabel>{t("payroll.firstName")}</FormLabel>
              <FormControl>
                <Input {...field} className="h-10" data-testid="input-edit-first-name" />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={editEmployeeForm.control}
          name="lastName"
          render={({ field }) => (
            <FormItem className="xl:col-span-2">
              <FormLabel>{t("payroll.lastName")}</FormLabel>
              <FormControl>
                <Input {...field} className="h-10" data-testid="input-edit-last-name" />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={editEmployeeForm.control}
          name="code"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t("payroll.employeeCode")}</FormLabel>
              <FormControl>
                <Input {...field} value={field.value || ""} className="h-10" data-testid="input-edit-code" />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={editEmployeeForm.control}
          name="monthlySalary"
          render={({ field }) => (
            <FormItem>
              <FormLabel>
                {tNode("payroll.monthlySalaryLabel", { watch: editEmployeeForm.watch("salaryCurrency") ?? "USD" })}
              </FormLabel>
              <SalaryCurrencySelector
                currency={editEmployeeForm.watch("salaryCurrency") ?? "USD"}
                rate={editEmployeeForm.watch("salaryExchangeRate")}
                amount={field.value ?? ""}
                onChange={(currency, rate, amount) => {
                  editEmployeeForm.setValue("salaryCurrency", currency);
                  editEmployeeForm.setValue("salaryExchangeRate", rate);
                  field.onChange(amount);
                }}
              />
              <FormControl>
                <NumericInput
                  min="0"
                  step="0.01"
                  placeholder="0.00"
                  {...field}
                  className="h-10"
                  data-testid="input-edit-monthly-salary"
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={editEmployeeForm.control}
          name="department"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t("payroll.department")}</FormLabel>
              <FormControl>
                <Input
                  placeholder={t("payroll.eGWarehouse")}
                  {...field}
                  value={field.value || ""}
                  className="h-10"
                  data-testid="input-edit-department"
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={editEmployeeForm.control}
          name="joinDate"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t("payroll.startingDate")}</FormLabel>
              <FormControl>
                <Input
                  type="date"
                  {...field}
                  value={field.value || ""}
                  className="h-10"
                  data-testid="input-edit-join-date"
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
      </div>
    </section>
  );
}

function EmployeeDetailsSection() {
  const { t } = useModuleTranslation(payrollCatalog);
  return (
    <SectionTitle
      icon={UserRound}
      title={t("payroll.employeeDetails")}
      description={t("payroll.basicIdentityPayroll")}
    />
  );
}
