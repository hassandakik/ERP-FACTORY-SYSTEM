import { formatUsdOrZero } from "@/lib/moneyDisplay";
import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { TabsContent } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";

import {
  useFactoryWorkerAdvancesPanelState,
  type FactoryWorkerDetailModelProps,
} from "./useFactoryWorkerAdvancesPanelState";
import { FactoryWorkerAdvanceBalances } from "./FactoryWorkerAdvanceBalances";
import { FactoryWorkerAdvancesLedgerCard } from "./FactoryWorkerAdvancesLedgerCard";
import { FactoryWorkerRepaymentFields } from "./FactoryWorkerRepaymentFields";
import { FactoryWorkerRepaymentActions } from "./FactoryWorkerRepaymentActions";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog } from "@/i18n/catalog/factory-staff";

export function FactoryWorkerAdvancesPanel(props: FactoryWorkerDetailModelProps) {
  const { t, tNode } = useModuleTranslation(factoryStaffCatalog);
  const {
    advanceAmount,
    advanceCashAccountId,
    advanceDate,
    advanceNotes,
    advanceRepaymentType,
    bulkRepayCashAccountId,
    bulkRepayDates,
    bulkRepayMutation,
    bulkRepayOpen,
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
  } = useFactoryWorkerAdvancesPanelState(props);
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
                <Dialog
                  open={true}
                  onOpenChange={(open) => {
                    if (!open && !repaymentMutation.isPending) setRepayAdvanceId(null);
                  }}
                >
                  <DialogContent>
                    <DialogHeader>
                      <DialogTitle>{t("factory-staff.recordRepayment")}</DialogTitle>
                      <DialogDescription>
                        {tNode("factory-staff.advanceOfRemaining", {
                          amount: formatUsdOrZero(adv.amount),
                          remainingBalance: formatUsdOrZero(adv.remainingBalance),
                        })}
                      </DialogDescription>
                    </DialogHeader>
                    <FactoryWorkerRepaymentFields
                      repayDate={repayDate}
                      setRepayDate={setRepayDate}
                      maxRepay={maxRepay}
                      repayAmount={repayAmount}
                      setRepayAmount={setRepayAmount}
                      repayCashAccountId={repayCashAccountId}
                      setRepayCashAccountId={setRepayCashAccountId}
                      advanceDate={adv.advanceDate}
                      accountRequired={adv.repaymentType !== "manual_repayment"}
                      repayNotes={repayNotes}
                      setRepayNotes={setRepayNotes}
                    />
                    <FactoryWorkerRepaymentActions
                      onClose={() => setRepayAdvanceId(null)}
                      advanceDate={adv.advanceDate}
                      maxRepay={maxRepay}
                      accountRequired={adv.repaymentType !== "manual_repayment"}
                      wrapAdminAction={wrapAdminAction}
                      repaymentMutation={repaymentMutation}
                      repayAdvanceId={repayAdvanceId}
                      repayDate={repayDate}
                      repayAmount={repayAmount}
                      repayCashAccountId={repayCashAccountId}
                      repayNotes={repayNotes}
                    />
                  </DialogContent>
                </Dialog>
              );
            })()}

          {/* Bulk Repay All Loans Dialog */}
          {bulkRepayOpen &&
            (() => {
              const outstandingLoans = (workerAdvances || []).filter(
                (a) =>
                  a.repaymentType === "manual_repayment" && !a.fullyPaid && parseFloat(a.remainingBalance || "0") > 0
              );
              const totalToClear = outstandingLoans.reduce((s, a) => s + parseFloat(a.remainingBalance || "0"), 0);
              return (
                <Dialog
                  open={true}
                  onOpenChange={(open) => {
                    if (!open) setBulkRepayOpen(false);
                  }}
                >
                  <DialogContent className="max-w-lg" data-testid="dialog-bulk-repay">
                    <RepayAllLoansHeader />
                    <div className="space-y-4 py-2">
                      {/* Per-loan preview with individual editable dates */}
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
                              <div
                                key={a.id}
                                className="grid grid-cols-[1fr_auto_auto] gap-x-3 items-center px-3 py-2 text-sm"
                              >
                                <span className="text-muted-foreground whitespace-nowrap">
                                  {formatDate(a.advanceDate)}
                                </span>
                                <span className="font-mono text-end whitespace-nowrap">
                                  {formatUsdOrZero(a.remainingBalance)}
                                </span>
                                <input
                                  type="date"
                                  value={repayDate}
                                  onChange={(e) => setBulkRepayDates((prev) => ({ ...prev, [a.id]: e.target.value }))}
                                  className="h-7 rounded-sm border border-input bg-transparent px-2 text-xs w-32"
                                  aria-label={t("factory-staff.repayOn")}
                                  data-testid={`input-bulk-repay-date-${a.id}`}
                                />
                              </div>
                            );
                          })}
                        </div>
                        <TotalSection totalToClear={totalToClear} />
                      </div>
                      <div className="space-y-2">
                        <Label>{t("factory-staff.cashAccountReceivesRepayment")}</Label>
                        <UnifiedAccountPicker
                          value={bulkRepayCashAccountId}
                          onChange={setBulkRepayCashAccountId}
                          options={(cashAccounts || []).map((account) => ({
                            value: String(account.id),
                            name: account.name,
                          }))}
                          placeholder={t("factory-staff.selectCashAccount")}
                          testId="select-bulk-repay-cash"
                        />
                      </div>
                    </div>
                    <DialogFooter>
                      <Button
                        variant="outline"
                        onClick={() => setBulkRepayOpen(false)}
                        data-testid="button-cancel-bulk-repay"
                      >
                        {t("factory-staff.cancel")}
                      </Button>
                      <Button
                        onClick={() =>
                          wrapAdminAction(
                            () =>
                              bulkRepayMutation.mutate({
                                advances: outstandingLoans.map((a) => ({
                                  id: a.id,
                                  repaymentDate: bulkRepayDates[a.id] || getEndOfMonth(a.advanceDate),
                                })),
                                cashAccountId: bulkRepayCashAccountId ? parseInt(bulkRepayCashAccountId) : undefined,
                              }),
                            t("factory-staff.repayAllLoans")
                          )
                        }
                        disabled={bulkRepayMutation.isPending || outstandingLoans.length === 0}
                        data-testid="button-confirm-bulk-repay"
                      >
                        {bulkRepayMutation.isPending ? (
                          <>
                            <Loader2 className="h-4 w-4 me-1 animate-spin" /> {t("factory-staff.processing")}
                          </>
                        ) : (
                          t("factory-staff.repayAllAmount", { amount: formatUsdOrZero(totalToClear) })
                        )}
                      </Button>
                    </DialogFooter>
                  </DialogContent>
                </Dialog>
              );
            })()}
        </TabsContent>
      )}
    </>
  );
}

function RepayAllLoansHeader() {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  return (
    <DialogHeader>
      <DialogTitle>{t("factory-staff.repayAllOutstandingLoans")}</DialogTitle>
      <DialogDescription>{t("factory-staff.eachLoanIsRepaid")}</DialogDescription>
    </DialogHeader>
  );
}

function TotalSection({ totalToClear }: { totalToClear: number }) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  return (
    <div className="flex items-center justify-between px-3 py-2 bg-muted/50 border-t text-sm font-semibold">
      <span>{t("factory-staff.total")}</span>
      <span className="font-mono text-blue-700 dark:text-blue-400">{formatUsdOrZero(totalToClear)}</span>
    </div>
  );
}
