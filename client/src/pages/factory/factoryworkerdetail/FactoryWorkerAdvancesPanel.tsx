import { formatUsdOrZero } from "@/lib/moneyDisplay";
import { TabsContent } from "@/components/ui/tabs";

import {
  useFactoryWorkerAdvancesPanelState,
  type FactoryWorkerDetailModelProps,
} from "./useFactoryWorkerAdvancesPanelState";
import { FactoryWorkerAdvanceBalances } from "./FactoryWorkerAdvanceBalances";
import { FactoryWorkerAdvancesLedgerCard } from "./FactoryWorkerAdvancesLedgerCard";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog } from "@/i18n/catalog/factory-staff";
import { FactoryWorkerRepaymentDialog } from "./FactoryWorkerRepaymentDialog";
import { WorkerBulkRepayDialog } from "./WorkerBulkRepayDialog";

export function FactoryWorkerAdvancesPanel(props: FactoryWorkerDetailModelProps) {
  const { t, tNode } = useModuleTranslation(factoryStaffCatalog);
  const state = useFactoryWorkerAdvancesPanelState(props);
  const {
    advanceAmount,
    advanceCashAccountId,
    advanceDate,
    advanceNotes,
    advanceRepaymentType,
    canChangeExistingRecords,
    cashAccounts,
    createAdvanceMutation,
    expandedAdvanceId,
    formatDate,
    getEndOfMonth,
    repayAdvanceId,
    repayAmount,
    repayCashAccountId,
    repayDate,
    repayNotes,
    repaymentMutation,
    setAdvanceAmount,
    setAdvanceCashAccountId,
    setAdvanceDate,
    setAdvanceNotes,
    setAdvanceRepaymentType,
    setBulkRepayCashAccountId,
    setBulkRepayDates,
    setBulkRepayOpen,
    setExpandedAdvanceId,
    setRepayAdvanceId,
    setRepayAmount,
    setRepayCashAccountId,
    setRepayDate,
    setRepayNotes,
    setShowAdvanceForm,
    showAdvanceForm,
    showAdvances,
    workerAdvances,
    wrapAdminAction,
  } = state;
  return (
    <>
      {showAdvances && (
        <TabsContent value="advances" className="space-y-4">
          {/* Advance balance KPIs */}
          {(() => {
            const allOutstanding = (workerAdvances || []).filter((a) => !a.fullyPaid);
            const salaryDeductionBal = allOutstanding
              .filter((a) => a.repaymentType !== "manual_repayment")
              .reduce((s, a) => s + parseFloat(a.remainingBalance || "0"), 0);
            const loanBal = allOutstanding
              .filter((a) => a.repaymentType === "manual_repayment")
              .reduce((s, a) => s + parseFloat(a.remainingBalance || "0"), 0);
            const totalOwed = salaryDeductionBal + loanBal;
            return (
              <FactoryWorkerAdvanceBalances
                salaryDeductionBal={salaryDeductionBal}
                loanBal={loanBal}
                totalOwed={totalOwed}
              />
            );
          })()}

          <FactoryWorkerAdvancesLedgerCard
            advanceAmount={advanceAmount}
            advanceCashAccountId={advanceCashAccountId}
            advanceDate={advanceDate}
            advanceNotes={advanceNotes}
            advanceRepaymentType={advanceRepaymentType}
            canChangeExistingRecords={canChangeExistingRecords}
            cashAccounts={cashAccounts}
            createAdvanceMutation={createAdvanceMutation}
            expandedAdvanceId={expandedAdvanceId}
            formatDate={formatDate}
            getEndOfMonth={getEndOfMonth}
            setAdvanceAmount={setAdvanceAmount}
            setAdvanceCashAccountId={setAdvanceCashAccountId}
            setAdvanceDate={setAdvanceDate}
            setAdvanceNotes={setAdvanceNotes}
            setAdvanceRepaymentType={setAdvanceRepaymentType}
            setBulkRepayCashAccountId={setBulkRepayCashAccountId}
            setBulkRepayDates={setBulkRepayDates}
            setBulkRepayOpen={setBulkRepayOpen}
            setExpandedAdvanceId={setExpandedAdvanceId}
            setRepayAdvanceId={setRepayAdvanceId}
            setRepayAmount={setRepayAmount}
            setRepayCashAccountId={setRepayCashAccountId}
            setRepayDate={setRepayDate}
            setRepayNotes={setRepayNotes}
            setShowAdvanceForm={setShowAdvanceForm}
            showAdvanceForm={showAdvanceForm}
            workerAdvances={workerAdvances}
            wrapAdminAction={wrapAdminAction}
          />

          {repayAdvanceId &&
            (() => {
              const adv = (workerAdvances || []).find((a) => a.id === repayAdvanceId);
              if (!adv) return null;
              const maxRepay = parseFloat(adv.remainingBalance || "0");
              return (
                <FactoryWorkerRepaymentDialog
                  onClose={() => setRepayAdvanceId(null)}
                  title={t("factory-staff.recordRepayment")}
                  description={tNode("factory-staff.advanceOfRemaining", {
                    amount: formatUsdOrZero(adv.amount),
                    remainingBalance: formatUsdOrZero(adv.remainingBalance),
                  })}
                  maxRepay={maxRepay}
                  advanceDate={adv.advanceDate}
                  accountRequired={adv.repaymentType !== "manual_repayment"}
                  wrapAdminAction={wrapAdminAction}
                  repaymentMutation={repaymentMutation}
                  repayAdvanceId={repayAdvanceId}
                  repayment={{
                    date: repayDate,
                    amount: repayAmount,
                    cashAccountId: repayCashAccountId,
                    notes: repayNotes,
                  }}
                  onChange={{
                    date: setRepayDate,
                    amount: setRepayAmount,
                    cashAccountId: setRepayCashAccountId,
                    notes: setRepayNotes,
                  }}
                />
              );
            })()}

          {/* Bulk Repay All Loans Dialog */}
          <WorkerBulkRepayDialog state={state} />
        </TabsContent>
      )}
    </>
  );
}
