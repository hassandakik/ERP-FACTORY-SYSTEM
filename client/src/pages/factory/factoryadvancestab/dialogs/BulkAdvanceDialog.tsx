/**
 * BulkAdvanceDialog — extracted from AdvancesView.tsx during the Phase 4 split.
 *
 * Props are the parent-scope bindings the block referenced; they were
 * discovered from compiler errors rather than guessed.
 */
import { useQuery } from "@tanstack/react-query";

import { BulkAdvanceWorkerAmountsTable } from "./BulkAdvanceWorkerAmountsTable";
import type { AdvancesModel, AmountDueRecord } from "./bulkAdvanceColumns";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog } from "@/i18n/catalog/factory-payroll";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextField, FormSelectField } from "@/components/form-dialog/FormDialogFields";
import { useLinkedDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { FormAccountField } from "@/components/form-dialog/FormAccountField";

export function BulkAdvanceDialog({
  bulkAmounts,
  bulkForm,
  bulkMutation,
  bulkOpen,
  bulkSelected,
  cashAccounts,
  setBulkAmounts,
  setBulkForm,
  setBulkOpen,
  setBulkSelected,
  workers,
  keyOf,
}: {
  bulkAmounts: AdvancesModel["bulkAmounts"];
  bulkForm: AdvancesModel["bulkForm"];
  bulkMutation: AdvancesModel["bulkMutation"];
  bulkOpen: AdvancesModel["bulkOpen"];
  bulkSelected: AdvancesModel["bulkSelected"];
  cashAccounts: AdvancesModel["cashAccounts"];
  setBulkAmounts: AdvancesModel["setBulkAmounts"];
  setBulkForm: AdvancesModel["setBulkForm"];
  setBulkOpen: AdvancesModel["setBulkOpen"];
  setBulkSelected: AdvancesModel["setBulkSelected"];
  workers: AdvancesModel["workers"];
  keyOf: AdvancesModel["keyOf"];
}) {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  const { data: amountDue = {} } = useQuery<AmountDueRecord>({
    queryKey: keyOf("/api/factory/workers/amount-due"),
    queryFn: async () => {
      const res = await fetch("/api/factory/workers/amount-due", { credentials: "include" });
      if (!res.ok) return {};
      return res.json();
    },
    enabled: bulkOpen,
    staleTime: 0,
    refetchOnWindowFocus: false,
  });

  const close = () => {
    setBulkOpen(false);
    setBulkAmounts({});
    setBulkSelected(new Set());
  };

  const enteredCount = Array.from(bulkSelected).filter((wid) => parseFloat(bulkAmounts[wid] || "0") > 0).length;

  const form = useLinkedDialogForm(bulkForm);
  return (
    <FormDialog
      open={bulkOpen}
      onOpenChange={(open) => {
        if (!open) close();
      }}
      form={form}
      title={t("factory-payroll.bulkAdvance")}
      description={t("factory-payroll.recordAdvancesForMultiple")}
      onSubmit={() => bulkMutation.mutate()}
      submitKey="none"
      submit={{
        disabled: enteredCount === 0,
        label: t("factory-payroll.recordAdvances", { count: enteredCount }),
        pendingLabel: t("factory-payroll.saving"),
        testId: "button-submit-bulk-advance",
      }}
      pending={bulkMutation.isPending}
      cancel={{ label: t("factory-payroll.cancel"), testId: "button-cancel-bulk-advance" }}
      otherErrors="caller"
      contentClassName="max-w-4xl max-h-[90vh] overflow-y-auto"
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <FormTextField
          control={form.control}
          name="advanceDate"
          label={t("factory-payroll.date")}
          onValueChange={(advanceDate) => setBulkForm((p) => ({ ...p, advanceDate }))}
          inputProps={{ type: "date" }}
          testId="input-bulk-advance-date"
        />
        <FormAccountField
          control={form.control}
          name="cashAccountId"
          label={t("factory-payroll.cashAccount")}
          options={(cashAccounts || []).map((account) => ({ value: String(account.id), name: account.name }))}
          onValueChange={(cashAccountId) => setBulkForm((p) => ({ ...p, cashAccountId }))}
          placeholder={t("factory-payroll.optional2")}
          testId="select-bulk-cash-account"
        />
        <FormSelectField
          control={form.control}
          name="repaymentType"
          label={t("factory-payroll.repaymentType")}
          onValueChange={(repaymentType) => setBulkForm((p) => ({ ...p, repaymentType }))}
          options={[
            { value: "salary_deduction", label: t("factory-payroll.deductFromSalary") },
            { value: "manual_repayment", label: t("factory-payroll.manualRepaymentLoan") },
          ]}
          testId="select-bulk-repayment-type"
        />
        <FormTextField
          control={form.control}
          name="notes"
          label={t("factory-payroll.notes")}
          onValueChange={(notes) => setBulkForm((p) => ({ ...p, notes }))}
          inputProps={{ placeholder: t("factory-payroll.optionalNotesForAll2") }}
          testId="input-bulk-notes"
        />
      </div>
      <BulkAdvanceWorkerAmountsTable
        setBulkSelected={setBulkSelected}
        workers={workers}
        bulkSelected={bulkSelected}
        amountDue={amountDue}
        bulkAmounts={bulkAmounts}
        setBulkAmounts={setBulkAmounts}
      />
    </FormDialog>
  );
}
