import { ViewUsd } from "@/components/ViewUsd";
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
import { ErrorState } from "@/components/ui/page-state";

import type { AuditAdvance } from "../types";
import { RepaymentAuditSummary } from "./RepaymentAuditSummary";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog, factoryPayrollText } from "@/i18n/catalog/factory-payroll";
function sumMissingRepayments(advances: readonly AuditAdvance[]): number {
  return advances.reduce((sum, advance) => {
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
}

export function RepaymentAuditDialog({
  auditCashBalance,
  auditData,
  auditLoading,
  auditFailed,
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
  auditFailed: AdvancesModel["auditFailed"];
  cashAccounts: AdvancesModel["cashAccounts"];
  formatDate: AdvancesModel["formatDate"];
  refetchAudit: AdvancesModel["refetchAudit"];
  repayAuditForm: AdvancesModel["repayAuditForm"];
  repayAuditMutation: AdvancesModel["repayAuditMutation"];
  repayAuditOpen: AdvancesModel["repayAuditOpen"];
  setRepayAuditForm: AdvancesModel["setRepayAuditForm"];
  setRepayAuditOpen: AdvancesModel["setRepayAuditOpen"];
}) {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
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
        <RepaymentAuditHeader />

        {auditLoading ? (
          <div className="flex items-center gap-2 py-10 text-sm text-muted-foreground justify-center">
            <Loader2 className="h-4 w-4 animate-spin" />
            {t("factory-payroll.scanningAdvances")}
          </div>
        ) : auditFailed ? (
          <ErrorState />
        ) : !auditData ? null : (
          (() => {
            const { summary, advances: auditAdvances } = auditData;
            const missingTotal = sumMissingRepayments(auditAdvances);

            const grouped: Record<string, AuditAdvance[]> = {};
            for (const a of auditAdvances) {
              const k = a.workerName || factoryPayrollText("factory-payroll.worker3", { id: a.workerId });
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
          <RefreshButton refetchAudit={refetchAudit} auditLoading={auditLoading} />
          <Button variant="outline" onClick={() => setRepayAuditOpen(false)} data-testid="button-audit-cancel">
            {t("factory-payroll.cancel")}
          </Button>
          {recordChanges.allowed && (
            <PostMissingEntriesButton
              auditData={auditData}
              repayAuditForm={repayAuditForm}
              repayAuditMutation={repayAuditMutation}
            />
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RefreshButton({
  refetchAudit,
  auditLoading,
}: {
  refetchAudit: AdvancesModel["refetchAudit"];
  auditLoading: AdvancesModel["auditLoading"];
}) {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <Button
      variant="outline"
      onClick={voidAsync(() => refetchAudit())}
      disabled={auditLoading}
      aria-label={t("factory-payroll.refresh")}
      data-testid="button-audit-refresh"
    >
      {auditLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <SearchCheck className="h-4 w-4" />}
    </Button>
  );
}

function RepaymentAuditHeader() {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <DialogHeader>
      <DialogTitle>{t("factory-payroll.repaymentAuditSalaryDeduction")}</DialogTitle>
      <DialogDescription>{t("factory-payroll.scansEverySalaryDeduction")}</DialogDescription>
    </DialogHeader>
  );
}

function PostMissingEntriesButton({
  auditData,
  repayAuditForm,
  repayAuditMutation,
}: Pick<AdvancesModel, "auditData" | "repayAuditForm" | "repayAuditMutation">) {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  return (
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
          {t("factory-payroll.posting")}
        </>
      ) : (
        <ViewUsd
          prefix={`${factoryPayrollText("factory-payroll.postMissingEntries")} `}
          value={sumMissingRepayments(auditData?.advances ?? [])}
        />
      )}
    </Button>
  );
}
