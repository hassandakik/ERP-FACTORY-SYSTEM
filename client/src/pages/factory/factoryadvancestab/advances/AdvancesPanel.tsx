import { formatUsdOrZero } from "@/lib/moneyDisplay";
import { useState } from "react";
import type { AdvanceRecord } from "../types";
import { ReceiveRepaymentDialog } from "../dialogs/ReceiveRepaymentDialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { BulkAdvanceDialog } from "../dialogs/BulkAdvanceDialog";
import { RecordAdvanceDialog } from "../dialogs/RecordAdvanceDialog";
import { ReverseAdvanceDialog } from "../dialogs/ReverseAdvanceDialog";
import { RepaymentAuditDialog } from "../dialogs/RepaymentAuditDialog";
import { CashAccountAdjustmentDialog } from "../dialogs/CashAccountAdjustmentDialog";
import { RepayByMonthDialog } from "../dialogs/RepayByMonthDialog";
import { ConfirmRepaymentDialog } from "../dialogs/ConfirmRepaymentDialog";
import { PostAccountingPreviewDialog } from "../dialogs/PostAccountingPreviewDialog";
import { ReconcileBalancesDialog } from "../dialogs/ReconcileBalancesDialog";
import type { useAdvancesModel } from "./useAdvancesModel";
import { useAdvancesPanelState } from "./useAdvancesPanelState";
import { AdvancesPanelSection } from "./AdvancesPanelSection";
import { AdvancesToolbar } from "./AdvancesToolbar";
import { AdvancesStatsCards } from "./AdvancesStatsCards";
import { AdvancesBulkSelectionBar } from "./AdvancesBulkSelectionBar";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog } from "@/i18n/catalog/factory-payroll";

export function AdvancesPanel(props: { model: ReturnType<typeof useAdvancesModel> }) {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  const [repayTarget, setRepayTarget] = useState<AdvanceRecord | null>(null);
  const model = useAdvancesPanelState(props);
  const { canChangeExistingRecords, deleteMutation, deleteTarget, selectedIds, setDeleteTarget } = model;
  return (
    <div className="space-y-5">
      {/* Stats pills */}
      <AdvancesStatsCards {...model} />

      {/* Filter + actions row */}
      <AdvancesToolbar {...model} />

      {/* Bulk action bar — visible when rows are selected */}
      {selectedIds.size > 0 && <AdvancesBulkSelectionBar {...model} />}

      {/* Table */}
      <AdvancesPanelSection onRepay={setRepayTarget} {...model} />

      {canChangeExistingRecords && repayTarget && (
        <ReceiveRepaymentDialog advance={repayTarget} onClose={() => setRepayTarget(null)} />
      )}

      <BulkAdvanceDialog {...model} />

      <RecordAdvanceDialog {...model} />

      <Dialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("factory-payroll.deleteAdvance")}</DialogTitle>
            <AreYouSureYouSection deleteTarget={deleteTarget} />
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)} data-testid="button-cancel-delete">
              {t("factory-payroll.cancel")}
            </Button>
            <Button
              variant="destructive"
              onClick={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
              disabled={deleteMutation.isPending}
              data-testid="button-confirm-delete"
            >
              {deleteMutation.isPending ? t("factory-payroll.deleting") : t("factory-payroll.delete")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Reverse Advance Dialog */}
      <ReverseAdvanceDialog {...model} />

      {/* ── Repayment Audit Dialog ── */}
      <RepaymentAuditDialog {...model} />

      {/* ── Cash Account Adjustment Dialog ── */}
      <CashAccountAdjustmentDialog {...model} />

      {/* ── Repay by Month Dialog ── */}
      <RepayByMonthDialog {...model} />

      {/* ── Confirm Repay Dialog ── */}
      <ConfirmRepaymentDialog {...model} />

      <PostAccountingPreviewDialog {...model} />

      {/* Reconcile confirmation dialog */}
      <ReconcileBalancesDialog {...model} />
    </div>
  );
}

function AreYouSureYouSection({ deleteTarget }: { deleteTarget: AdvanceRecord | null }) {
  const { tNode } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <DialogDescription>
      {tNode("factory-payroll.areYouSureYou", {
        amount: formatUsdOrZero(deleteTarget?.amount),
        workerName: deleteTarget?.workerName,
      })}
    </DialogDescription>
  );
}
