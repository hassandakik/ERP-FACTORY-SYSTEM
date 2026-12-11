import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
/**
 * RepaymentAuditDialog — extracted from AdvancesView.tsx during the Phase 4 split.
 *
 * Props are the parent-scope bindings the block referenced; they were
 * discovered from compiler errors rather than guessed.
 */
import type { useAdvancesModel } from "../advances/useAdvancesModel";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";

type AdvancesModel = ReturnType<typeof useAdvancesModel>;
import { Loader2, SearchCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";

import type { AuditAdvance } from "../types";
import { RepaymentAuditSummary } from "./RepaymentAuditSummary";
export function RepaymentAuditDialog({
  auditCashBalance,
  auditData,
  auditLoading,
  cashAccounts,
  formatDate,
  refetchAudit,
  repayAuditForm,
  repayAuditMutation,
  repayAuditOpen,
  setRepayAuditForm,
  setRepayAuditOpen,
}: {
  auditCashBalance: AdvancesModel["auditCashBalance"];
  auditData: AdvancesModel["auditData"];
  auditLoading: AdvancesModel["auditLoading"];
  cashAccounts: AdvancesModel["cashAccounts"];
  formatDate: AdvancesModel["formatDate"];
  refetchAudit: AdvancesModel["refetchAudit"];
  repayAuditForm: AdvancesModel["repayAuditForm"];
  repayAuditMutation: AdvancesModel["repayAuditMutation"];
  repayAuditOpen: AdvancesModel["repayAuditOpen"];
  setRepayAuditForm: AdvancesModel["setRepayAuditForm"];
  setRepayAuditOpen: AdvancesModel["setRepayAuditOpen"];
}) {
  const fmt = useDisplayUsdFormatter();
  const recordChanges = useExistingRecordChangeAccess();
  return (
    <Dialog
      open={repayAuditOpen}
      onOpenChange={(open) => {
        setRepayAuditOpen(open);
        if (!open) setRepayAuditForm({ cashAccountId: "", repaymentDate: "" });
      }}
    >
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Repayment Audit — Salary Deduction Advances</DialogTitle>
          <DialogDescription>
            Scans every Salary Deduction advance and finds ones where the cash account is missing an entry — either the
            voucher was deleted (Case A) or the advance was marked paid without any repayment record (Case B).
          </DialogDescription>
        </DialogHeader>

        {auditLoading ? (
          <div className="flex items-center gap-2 py-10 text-sm text-muted-foreground justify-center">
            <Loader2 className="h-4 w-4 animate-spin" />
            Scanning advances…
          </div>
        ) : !auditData ? null : (
          (() => {
            const { summary, advances: auditAdvances } = auditData;
            const missingTotal = auditAdvances.reduce((sum, advance) => {
              if (advance.caseType === "missing_voucher") {
                return (
                  sum +
                  advance.missingVoucherRepayments.reduce(
                    (repaymentSum, repayment) => repaymentSum + parseFloat(repayment.amount || "0"),
                    0
                  )
                );
              }
              return sum + parseFloat(advance.amount || "0");
            }, 0);

            const grouped: Record<string, AuditAdvance[]> = {};
            for (const a of auditAdvances) {
              const k = a.workerName || `Worker #${a.workerId}`;
              if (!grouped[k]) grouped[k] = [];
              grouped[k].push(a);
            }

            return (
              <RepaymentAuditSummary
                summary={summary}
                auditAdvances={auditAdvances}
                cashAccounts={cashAccounts}
                repayAuditForm={repayAuditForm}
                setRepayAuditForm={setRepayAuditForm}
                auditCashBalance={auditCashBalance}
                missingTotal={missingTotal}
                grouped={grouped}
                formatDate={formatDate}
              />
            );
          })()
        )}

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => refetchAudit()}
            disabled={auditLoading}
            data-testid="button-audit-refresh"
          >
            {auditLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <SearchCheck className="h-4 w-4" />}
          </Button>
          <Button variant="outline" onClick={() => setRepayAuditOpen(false)} data-testid="button-audit-cancel">
            Cancel
          </Button>
          {recordChanges.allowed && (
            <Button
              onClick={() => repayAuditMutation.mutate(repayAuditForm)}
              disabled={
                !auditData ||
                auditData.advances.length === 0 ||
                !repayAuditForm.cashAccountId ||
                !repayAuditForm.repaymentDate ||
                repayAuditMutation.isPending
              }
              data-testid="button-audit-confirm"
            >
              {repayAuditMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 me-2 animate-spin" />
                  Posting…
                </>
              ) : (
                `Post Missing Entries — ${fmt(
                  auditData?.advances.reduce(
                    (sum, advance) =>
                      sum +
                      (advance.caseType === "missing_voucher"
                        ? advance.missingVoucherRepayments.reduce(
                            (repaymentSum, repayment) => repaymentSum + parseFloat(repayment.amount || "0"),
                            0
                          )
                        : parseFloat(advance.amount || "0")),
                    0
                  ) ?? 0
                )}`
              )}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
