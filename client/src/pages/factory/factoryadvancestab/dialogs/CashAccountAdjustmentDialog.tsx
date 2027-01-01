/**
 * CashAccountAdjustmentDialog — extracted from AdvancesView.tsx during the Phase 4 split.
 * The page keeps the starting values in `cashAdjForm`.
 */
import { z } from "zod";
import { FormAccountField } from "@/components/form-dialog/FormAccountField";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormNumberField, FormSelectField, FormTextField } from "@/components/form-dialog/FormDialogFields";
import { numberText, requiredChoice, requiredText } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { ViewUsd } from "@/components/ViewUsd";
import type { useAdvancesModel } from "../advances/useAdvancesModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog, FactoryPayrollMessage } from "@/i18n/catalog/factory-payroll";

type AdvancesModel = ReturnType<typeof useAdvancesModel>;

const cashAdjustmentSchema = z.object({
  cashAccountId: requiredChoice(),
  amount: numberText({ positive: true }),
  direction: z.string(),
  date: requiredText(),
  narration: z.string(),
});

const DIRECTIONS = [
  {
    value: "credit",
    label: (
      <>
        <FactoryPayrollMessage k="factory-payroll.creditReduceBalance" />
      </>
    ),
  },
  {
    value: "debit",
    label: (
      <>
        <FactoryPayrollMessage k="factory-payroll.debitIncreaseBalance" />
      </>
    ),
  },
];

export function CashAccountAdjustmentDialog({
  cashAccounts,
  cashAdjForm: startValues,
  cashAdjMutation,
  cashAdjOpen,
  setCashAdjOpen,
}: Pick<AdvancesModel, "cashAccounts" | "cashAdjForm" | "cashAdjMutation" | "cashAdjOpen" | "setCashAdjOpen">) {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  const form = useFormDialogForm(cashAdjustmentSchema, startValues);
  const values = form.watch();
  return (
    <FormDialog
      open={cashAdjOpen}
      onOpenChange={setCashAdjOpen}
      form={form}
      title={t("factory-payroll.cashAccountBalanceAdjustment")}
      description={t("factory-payroll.postsACorrectingJournal")}
      resetValues={() => ({ ...startValues })}
      onSubmit={(submitted) => cashAdjMutation.mutateAsync(submitted)}
      pending={cashAdjMutation.isPending}
      submit={{
        label: <PostAdjustmentLabel values={values} />,
        pendingLabel: t("factory-payroll.posting"),
        testId: "button-cadj-confirm",
      }}
      otherErrors="caller"
      contentClassName="max-w-lg"
      cancel={{ testId: "button-cadj-cancel" }}
    >
      <FormAccountField
        control={form.control}
        name="cashAccountId"
        label={t("factory-payroll.cashAccount")}
        required
        options={(cashAccounts || []).map((account) => ({ value: String(account.id), name: account.name }))}
        placeholder={t("factory-payroll.selectCashAccount2")}
        testId="select-cadj-account"
      />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <FormNumberField
          control={form.control}
          name="amount"
          label={t("factory-payroll.adjustmentAmount")}
          required
          testId="input-cadj-amount"
          inputProps={{ min: "0.01", step: "0.01", placeholder: "0.00" }}
        />
        <FormSelectField
          control={form.control}
          name="direction"
          label={t("factory-payroll.direction")}
          testId="select-cadj-direction"
          options={DIRECTIONS}
        />
      </div>
      <FormTextField
        control={form.control}
        name="date"
        label={t("factory-payroll.date")}
        required
        testId="input-cadj-date"
        inputProps={{ type: "date" }}
      />
      <FormTextField
        control={form.control}
        name="narration"
        label={t("factory-payroll.narration")}
        testId="input-cadj-narration"
      />
      {values.cashAccountId && values.amount && parseFloat(values.amount) > 0 && (
        <CashAdjustmentJournalPreview cashAccounts={cashAccounts} cashAdjForm={values} />
      )}
    </FormDialog>
  );
}

function PostAdjustmentLabel({ values }: { values: z.infer<typeof cashAdjustmentSchema> }) {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  const action = t(values.direction === "credit" ? "factory-payroll.postCredit" : "factory-payroll.postDebit");
  return <ViewUsd prefix={`${action} `} value={values.amount} />;
}

function CashAdjustmentJournalPreview({
  cashAccounts,
  cashAdjForm,
}: {
  cashAccounts: AdvancesModel["cashAccounts"];
  cashAdjForm: z.infer<typeof cashAdjustmentSchema>;
}) {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  const acct = (cashAccounts || []).find((a) => String(a.id) === cashAdjForm.cashAccountId);
  const isCredit = cashAdjForm.direction === "credit";
  return (
    <div className="rounded-md border overflow-hidden text-sm">
      <div className="grid grid-cols-3 [&>*]:min-w-0 [&>*]:wrap-anywhere px-3 py-1.5 bg-muted/20 text-xs font-medium text-muted-foreground">
        <span>{t("factory-payroll.account")}</span>
        <span className="text-end text-brand-soft-foreground">DR</span>
        <span className="text-end text-warning-soft-foreground">CR</span>
      </div>
      <div className="grid grid-cols-3 [&>*]:min-w-0 [&>*]:wrap-anywhere px-3 py-2 border-t">
        <span className="text-muted-foreground">{t("factory-payroll.advanceAdjustments")}</span>
        <span className="text-end font-mono text-brand-soft-foreground">
          {isCredit ? <ViewUsd value={cashAdjForm.amount} /> : "—"}
        </span>
        <span className="text-end font-mono text-warning-soft-foreground">
          {isCredit ? "—" : <ViewUsd value={cashAdjForm.amount} />}
        </span>
      </div>
      <div className="grid grid-cols-3 [&>*]:min-w-0 [&>*]:wrap-anywhere px-3 py-2 border-t">
        <span className="text-muted-foreground">{acct?.name ?? t("factory-payroll.cashAccount")}</span>
        <span className="text-end font-mono text-brand-soft-foreground">
          {isCredit ? "—" : <ViewUsd value={cashAdjForm.amount} />}
        </span>
        <span className="text-end font-mono text-warning-soft-foreground">
          {isCredit ? <ViewUsd value={cashAdjForm.amount} /> : "—"}
        </span>
      </div>
    </div>
  );
}
