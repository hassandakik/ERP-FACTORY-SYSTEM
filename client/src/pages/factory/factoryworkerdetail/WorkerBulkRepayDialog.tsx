// "Repay all loans" on a worker's Advances tab (./FactoryWorkerAdvancesPanel.tsx).
import { FormAccountField } from "@/components/form-dialog/FormAccountField";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { useLinkedDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { Input } from "@/components/ui/input";
import { formatUsdOrZero } from "@/lib/moneyDisplay";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog } from "@/i18n/catalog/factory-staff";
import type { useFactoryWorkerAdvancesPanelState } from "./useFactoryWorkerAdvancesPanelState";

type AdvancesState = ReturnType<typeof useFactoryWorkerAdvancesPanelState>;

function outstandingManualLoans(advances: AdvancesState["workerAdvances"]) {
  return (advances || []).filter(
    (a) => a.repaymentType === "manual_repayment" && !a.fullyPaid && parseFloat(a.remainingBalance || "0") > 0
  );
}

export function WorkerBulkRepayDialog({ state }: { state: AdvancesState }) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  const { bulkRepayCashAccountId, bulkRepayDates, bulkRepayMutation, cashAccounts, formatDate, getEndOfMonth } = state;
  const { setBulkRepayCashAccountId, setBulkRepayDates, setBulkRepayOpen, workerAdvances, wrapAdminAction } = state;
  const form = useLinkedDialogForm({ cashAccountId: bulkRepayCashAccountId });
  const outstandingLoans = outstandingManualLoans(workerAdvances);
  const totalToClear = outstandingLoans.reduce((s, a) => s + parseFloat(a.remainingBalance || "0"), 0);
  const repayAll = () =>
    bulkRepayMutation.mutate({
      advances: outstandingLoans.map((a) => ({
        id: a.id,
        repaymentDate: bulkRepayDates[a.id] || getEndOfMonth(a.advanceDate),
      })),
      cashAccountId: bulkRepayCashAccountId ? parseInt(bulkRepayCashAccountId) : undefined,
    });
  return (
    <FormDialog
      open={state.bulkRepayOpen}
      onOpenChange={setBulkRepayOpen}
      form={form}
      title={t("factory-staff.repayAllOutstandingLoans")}
      description={t("factory-staff.eachLoanIsRepaid")}
      onSubmit={() => wrapAdminAction(repayAll, t("factory-staff.repayAllLoans"))}
      submitKey="none"
      submit={{
        disabled: outstandingLoans.length === 0,
        label: t("factory-staff.repayAllAmount", { amount: formatUsdOrZero(totalToClear) }),
        pendingLabel: t("factory-staff.processing"),
        testId: "button-confirm-bulk-repay",
      }}
      pending={bulkRepayMutation.isPending}
      cancel={{ label: t("factory-staff.cancel"), testId: "button-cancel-bulk-repay" }}
      otherErrors="caller"
      contentClassName="max-w-lg"
      contentTestId="dialog-bulk-repay"
    >
      <div className="rounded-md border overflow-hidden">
        <div className="grid grid-cols-[1fr_auto_auto] gap-x-3 px-3 py-1.5 bg-muted text-xs font-medium text-muted-foreground">
          <span>{t("factory-staff.loanIssued")}</span>
          <span className="text-end">{t("factory-staff.amount")}</span>
          <span className="text-end">{t("factory-staff.repayOn")}</span>
        </div>
        <div className="divide-y max-h-56 overflow-y-auto">
          {outstandingLoans.map((a) => {
            const repayDate = bulkRepayDates[a.id] || getEndOfMonth(a.advanceDate);
            return (
              <div key={a.id} className="grid grid-cols-[1fr_auto_auto] gap-x-3 items-center px-3 py-2 text-sm">
                <span className="text-muted-foreground whitespace-nowrap">{formatDate(a.advanceDate)}</span>
                <span className="font-mono text-end whitespace-nowrap">{formatUsdOrZero(a.remainingBalance)}</span>
                <Input
                  type="date"
                  value={repayDate}
                  onChange={(e) => setBulkRepayDates((prev) => ({ ...prev, [a.id]: e.target.value }))}
                  className="h-7 px-2 text-xs w-32"
                  aria-label={t("factory-staff.repayOn")}
                  data-testid={`input-bulk-repay-date-${a.id}`}
                />
              </div>
            );
          })}
        </div>
        <TotalSection totalToClear={totalToClear} />
      </div>
      <FormAccountField
        control={form.control}
        name="cashAccountId"
        label={t("factory-staff.cashAccountReceivesRepayment")}
        onValueChange={setBulkRepayCashAccountId}
        options={(cashAccounts || []).map((account) => ({ value: String(account.id), name: account.name }))}
        placeholder={t("factory-staff.selectCashAccount")}
        testId="select-bulk-repay-cash"
      />
    </FormDialog>
  );
}

function TotalSection({ totalToClear }: { totalToClear: number }) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  return (
    <div className="flex items-center justify-between px-3 py-2 bg-muted/50 border-t text-sm font-semibold">
      <span>{t("factory-staff.total")}</span>
      <span className="font-mono text-brand-soft-foreground">{formatUsdOrZero(totalToClear)}</span>
    </div>
  );
}
