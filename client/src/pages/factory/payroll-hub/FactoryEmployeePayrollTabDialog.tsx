// Extracted from ./FactoryEmployeePayrollTab.tsx
import { DollarSign, Loader2, Minus, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NumericInput } from "@/components/ui/numeric-input";
import type { useFactoryEmployeePayrollTabState } from "./useFactoryEmployeePayrollTabState";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog } from "@/i18n/catalog/factory-payroll";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextField } from "@/components/form-dialog/FormDialogFields";

type PayrollState = ReturnType<typeof useFactoryEmployeePayrollTabState>;

export function FactoryEmployeePayrollTabDialog({
  employees,
  loadPreview,
  payrollForm: form,
  payrollMutation,
  payrollOpen,
  previewLoading,
  previewRows,
  setPayrollOpen,
  totalNet,
}: Pick<
  PayrollState,
  | "employees"
  | "loadPreview"
  | "payrollForm"
  | "payrollMutation"
  | "payrollOpen"
  | "previewLoading"
  | "previewRows"
  | "setPayrollOpen"
  | "totalNet"
>) {
  const { t, tNode } = useModuleTranslation(factoryPayrollCatalog);
  const fmt = useDisplayUsdFormatter();
  return (
    <FormDialog
      open={payrollOpen}
      onOpenChange={setPayrollOpen}
      form={form}
      title={t("factory-payroll.runEmployeePayroll")}
      description={t("factory-payroll.salaryIsAutoCalculated")}
      resetValues={() => form.getValues()}
      onSubmit={(run) => payrollMutation.mutateAsync(run)}
      pending={payrollMutation.isPending}
      submit={{
        disabled: totalNet === 0,
        label: (
          <>
            <DollarSign className="h-4 w-4 me-2" />
            {tNode("factory-payroll.pay2", { fmt: fmt(totalNet) })}
          </>
        ),
        testId: "button-confirm-payroll",
      }}
      submitKey="none"
      otherErrors="caller"
      contentClassName="max-w-2xl max-h-[90vh] overflow-y-auto"
    >
      <PayrollPeriodFields form={form} loadPreview={loadPreview} previewLoading={previewLoading} />
      <div className="grid grid-cols-2 gap-3">
        <FormTextField
          control={form.control}
          name="effectiveDate"
          label={
            <>
              {t("factory-payroll.effectiveDate")}{" "}
              <span className="text-muted-foreground">{t("factory-payroll.optional")}</span>
            </>
          }
          testId="input-payroll-effective-date"
          inputProps={{ type: "date" }}
        />
        <FormTextField
          control={form.control}
          name="notes"
          label={t("factory-payroll.notes")}
          testId="input-payroll-notes"
          inputProps={{ placeholder: t("factory-payroll.eGMarch2026") }}
        />
      </div>

      <p className="text-xs text-muted-foreground">{t("factory-payroll.usdInput")}</p>
      {/* Column headers */}
      <PayrollLinesHeader />

      <div className="rounded-md border divide-y">
        {employees.map((emp) => (
          <EmployeePayrollPreviewRow key={emp.id} emp={emp} previewRows={previewRows} payrollForm={form} />
        ))}
      </div>

      <div className="flex justify-between text-sm font-medium pt-1 border-t">
        <span>{t("factory-payroll.totalNetPayroll")}</span>
        <span className="font-mono">{fmt(totalNet)}</span>
      </div>
    </FormDialog>
  );
}

function PayrollPeriodFields({
  form,
  loadPreview,
  previewLoading,
}: { form: PayrollState["payrollForm"] } & Pick<PayrollState, "loadPreview" | "previewLoading">) {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  const dateInput = { type: "date" };
  return (
    <div className="grid grid-cols-[1fr_1fr_1fr_auto] gap-3 items-end">
      <FormTextField
        control={form.control}
        name="startDate"
        label={t("factory-payroll.periodStart")}
        testId="input-payroll-start"
        inputProps={dateInput}
      />
      <FormTextField
        control={form.control}
        name="endDate"
        label={t("factory-payroll.periodEnd")}
        testId="input-payroll-end"
        inputProps={dateInput}
      />
      <FormTextField
        control={form.control}
        name="payDate"
        label={t("factory-payroll.paymentDate")}
        testId="input-payroll-date"
        inputProps={dateInput}
      />
      <Button
        type="button"
        variant="outline"
        onClick={voidAsync(loadPreview)}
        disabled={previewLoading}
        data-testid="button-recalculate-payroll"
        title={t("factory-payroll.recalculateSalariesForSelected")}
      >
        {previewLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
      </Button>
    </div>
  );
}
function PayrollLinesHeader() {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <div className="grid grid-cols-[1fr_80px_80px_80px_24px_80px_80px] gap-x-2 items-center px-3 pb-1 text-xs text-muted-foreground font-medium border-b">
      <span>{t("factory-payroll.employee")}</span>
      <span className="text-end">{t("factory-payroll.days")}</span>
      <span className="text-end">{t("factory-payroll.salary")}</span>
      <span className="text-end">{t("factory-payroll.advance")}</span>
      <span />
      <span className="text-end">{t("factory-payroll.deduct2")}</span>
      <span className="text-end">{t("factory-payroll.net")}</span>
    </div>
  );
}

function EmployeePayrollPreviewRow({
  emp,
  previewRows,
  payrollForm,
}: Pick<ReturnType<typeof useFactoryEmployeePayrollTabState>, "previewRows" | "payrollForm"> & {
  emp: ReturnType<typeof useFactoryEmployeePayrollTabState>["employees"][number];
}) {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  const fmt = useDisplayUsdFormatter();
  const [amounts, deductions] = payrollForm.watch(["amounts", "deductions"]);
  const change = (field: "amounts" | "deductions", value: string) =>
    payrollForm.setValue(field, { ...payrollForm.getValues(field), [emp.id]: value }, { shouldDirty: true });
  const p = previewRows[emp.id];
  const sal = parseFloat(amounts[emp.id] || "0") || 0;
  const ded = parseFloat(deductions[emp.id] || "0") || 0;
  const net = Math.max(0, sal - ded);
  return (
    <div className="grid grid-cols-[1fr_80px_80px_80px_24px_80px_80px] gap-x-2 items-center px-3 py-2">
      <div className="min-w-0">
        <p className="text-sm font-medium truncate">
          {emp.firstName} {emp.lastName}
        </p>
        <p className="text-xs text-muted-foreground">{emp.code || emp.department || ""}</p>
      </div>
      <div className="text-end text-xs text-muted-foreground">
        {p ? (
          <span
            title={t("factory-payroll.effectiveHalfAbsent", {
              presentDays: String(p.presentDays),
              halfDays: String(p.halfDays),
              absentDays: String(p.absentDays),
            })}
          >
            {`${p.presentDays}/${p.daysInMonth}`}
          </span>
        ) : (
          <span className="text-muted-foreground">-</span>
        )}
      </div>
      <NumericInput
        className="w-20 text-end text-sm"
        placeholder="0.00"
        value={amounts[emp.id] || ""}
        onChange={(e) => change("amounts", e.target.value)}
        aria-label={`${emp.firstName} ${emp.lastName}: ${t("factory-payroll.salary")}`}
        data-testid={`input-payroll-amount-${emp.id}`}
      />
      <div className="text-end text-xs text-muted-foreground">
        {p && parseFloat(p.outstandingAdvance) > 0 ? (
          <span className="text-warning-soft-foreground">{fmt(p.outstandingAdvance)}</span>
        ) : (
          <span>-</span>
        )}
      </div>
      <Minus className="h-3.5 w-3.5 text-muted-foreground shrink-0 mx-auto" />
      <NumericInput
        className="w-20 text-end text-sm"
        placeholder="0.00"
        min="0"
        value={deductions[emp.id] || ""}
        onChange={(e) => change("deductions", e.target.value)}
        aria-label={`${emp.firstName} ${emp.lastName}: ${t("factory-payroll.deduct2")}`}
        data-testid={`input-payroll-deduction-${emp.id}`}
      />
      <div className={`text-end font-mono text-sm font-semibold ${ded > 0 ? "text-warning-soft-foreground" : ""}`}>
        {fmt(net)}
      </div>
    </div>
  );
}
