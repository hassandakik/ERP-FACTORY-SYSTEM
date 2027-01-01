import { emptyExtraChargeForm } from "@/pages/factory/factoryinsurance/useInsuranceExtraCharges";
// Extracted from ./FactoryInsurance.tsx to keep that module under the source-size cap.
import { activationProps } from "@/lib/keyboardActivation";
import { BookOpen, DollarSign, UserCheck, Users } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { useFactoryInsuranceState } from "./useFactoryInsuranceState";
import { formatUsd } from "@/lib/moneyDisplay";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog } from "@/i18n/catalog/factory-payroll";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormNumberField, FormTextField, FormTextareaField } from "@/components/form-dialog/FormDialogFields";
import { FormAccountField } from "@/components/form-dialog/FormAccountField";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { numberText, requiredChoice } from "@/components/form-dialog/formSchemas";
import { z } from "zod";

type ExtraCharges = ReturnType<typeof useFactoryInsuranceState>["extraCharges"];

const extraChargeSchema = z.object({
  date: z.string(),
  amount: numberText(),
  debitAccountId: requiredChoice(),
  creditAccountId: requiredChoice(),
  notes: z.string(),
});

export function FactoryInsuranceDialogSection({ extraCharges }: { extraCharges: ExtraCharges }) {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  const { extraChargesMutation, ledgerAccounts, showExtraCharges, setShowExtraCharges } = extraCharges;
  const form = useFormDialogForm(extraChargeSchema, emptyExtraChargeForm());
  const [debitAccountId, creditAccountId] = form.watch(["debitAccountId", "creditAccountId"]);
  const options = ledgerAccounts.map((account) => ({ value: String(account.id), name: account.name }));
  return (
    <FormDialog
      open={showExtraCharges}
      onOpenChange={setShowExtraCharges}
      form={form}
      title={t("factory-payroll.addExtraCharges")}
      resetValues={emptyExtraChargeForm}
      onSubmit={(values) => extraChargesMutation.mutateAsync(values)}
      pending={extraChargesMutation.isPending}
      submit={{
        disabled: debitAccountId !== "" && debitAccountId === creditAccountId,
        label: t("factory-payroll.postVoucher"),
        testId: "button-extra-charges-submit",
      }}
      otherErrors="caller"
      contentClassName="max-w-md"
    >
      <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-3">
        <FormTextField
          control={form.control}
          name="date"
          label={t("factory-payroll.date")}
          inputProps={{ type: "date" }}
        />
        <FormNumberField
          control={form.control}
          name="amount"
          label={t("factory-payroll.amount")}
          required
          inputProps={{ min: "0", step: "0.01", placeholder: "0.00" }}
        />
      </div>
      <FormAccountField
        control={form.control}
        name="debitAccountId"
        label={t("factory-payroll.debitAccountDr")}
        required
        options={options}
        placeholder={t("factory-payroll.searchAccountName")}
      />
      <FormAccountField
        control={form.control}
        name="creditAccountId"
        label={t("factory-payroll.creditAccountCr")}
        required
        options={options}
        placeholder={t("factory-payroll.searchAccountName")}
      />
      <FormTextareaField
        control={form.control}
        name="notes"
        label={
          <>
            {t("factory-payroll.notes")}{" "}
            <span className="text-xs text-muted-foreground">{t("factory-payroll.savedAsVoucherDescription")}</span>
          </>
        }
        textareaProps={{
          placeholder: t("factory-payroll.eGExtraInsurance"),
          "aria-label": t("factory-payroll.notes"),
          rows: 2,
        }}
      />
    </FormDialog>
  );
}
export function FactoryInsuranceSection({
  insExpenseBalance,
  insuranceExpenseAccount,
  stats,
}: Pick<ExtraCharges, "insExpenseBalance" | "insuranceExpenseAccount"> &
  Pick<ReturnType<typeof useFactoryInsuranceState>, "stats">) {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <Card className="relative overflow-hidden rounded-2xl border-brand-soft-border bg-brand-soft shadow-sm dark:bg-[hsl(var(--factory-hue)_67%_23%)]  ">
        <CardContent className="p-5">
          <div className="flex items-center gap-3">
            <Users className="h-10 w-10 shrink-0 rounded-xl bg-brand/15 p-2 text-brand-soft-foreground" />
            <span className="text-sm font-medium text-muted-foreground">{t("factory-payroll.totalMembers")}</span>
          </div>
          <div className="mt-2 text-3xl font-bold tracking-tight text-brand-soft-foreground" data-testid="stat-total">
            {stats.total}
          </div>
        </CardContent>
      </Card>
      <Card className="relative overflow-hidden rounded-2xl border-success-soft-border bg-success-soft shadow-sm dark:bg-card  ">
        <CardContent className="p-5">
          <div className="flex items-center gap-3">
            <UserCheck className="h-10 w-10 shrink-0 rounded-xl bg-success-soft p-2 text-success-soft-foreground" />
            <span className="text-sm font-medium text-muted-foreground">{t("factory-payroll.active")}</span>
          </div>
          <div
            className="mt-2 text-3xl font-bold tracking-tight text-success-soft-foreground"
            data-testid="stat-active"
          >
            {stats.active}
          </div>
        </CardContent>
      </Card>
      <Card className="relative overflow-hidden rounded-2xl border-brand-soft-border bg-brand-soft shadow-sm dark:bg-[hsl(var(--factory-hue)_42%_26%)]  ">
        <CardContent className="p-5">
          <div className="flex items-center gap-3">
            <DollarSign className="h-10 w-10 shrink-0 rounded-xl bg-brand/15 p-2 text-brand-soft-foreground" />
            <span className="text-sm font-medium text-muted-foreground">{t("factory-payroll.monthlyTotal")}</span>
          </div>
          <div className="mt-2 text-3xl font-bold tracking-tight text-brand-soft-foreground" data-testid="stat-amount">
            {formatUsd(stats.totalAmount, stats.totalAmount % 1 === 0 ? 0 : 2)}
          </div>
        </CardContent>
      </Card>
      <Card
        className={`relative overflow-hidden rounded-2xl border-warning-soft-border bg-warning-soft shadow-sm dark:bg-card ${insuranceExpenseAccount ? "cursor-pointer transition-all hover:ring-2 hover:ring-warning/30" : ""}`}
        {...(insuranceExpenseAccount
          ? activationProps(() =>
              window.open(`/factory/accounts?accountId=${insuranceExpenseAccount.id}&accountType=ledger`, "_blank")
            )
          : {})}
      >
        <CardContent className="p-5">
          <div className="flex items-center gap-3">
            <BookOpen className="h-10 w-10 shrink-0 rounded-xl bg-warning-soft p-2 text-warning-soft-foreground" />
            <span className="text-sm font-medium text-muted-foreground">{t("factory-payroll.insuranceExpense")}</span>
          </div>
          <div
            className="mt-2 font-mono text-3xl font-bold tracking-tight text-warning-soft-foreground"
            data-testid="stat-expense-balance"
          >
            {insExpenseBalance != null
              ? (() => {
                  const v = Math.abs(insExpenseBalance.balance);
                  return `${v % 1 === 0 ? v.toFixed(0) : v.toFixed(2)}`;
                })()
              : "—"}
          </div>
          {insExpenseBalance != null && (
            <div className="text-xs text-muted-foreground mt-0.5">
              {insExpenseBalance.balance <= 0 ? t("factory-payroll.crBalance") : t("factory-payroll.drBalance")}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
