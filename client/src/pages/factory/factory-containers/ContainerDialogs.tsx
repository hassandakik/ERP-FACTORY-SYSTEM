import { useSaveAction } from "@/hooks/use-save-action";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { factoryApiRequest } from "@/lib/factoryApi";
import { useAdminOverride } from "@/hooks/use-admin-override";
import type { BulkDeleteDialogProps, ReverseOffloadDialogProps } from "./SingleDeleteDialog";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryContainersCatalog } from "@/i18n/catalog/factory-containers";
export { SingleDeleteDialog } from "./SingleDeleteDialog";

// ── Bulk Delete Dialog ────────────────────────────────────────────────────────

/** Everything a deleted container changes. */
const DELETED_CONTAINER_QUERIES = [
  [API.factory.containers.path],
  [API.factory.suppliers.path],
  [API.factory.rawStock.path],
  [API.vouchers.root.path],
  [API.factory.daybook.path],
];

export function BulkDeleteDialog({ open, selectedIds, onClose, onDeleted }: BulkDeleteDialogProps) {
  const { t, tNode } = useModuleTranslation(factoryContainersCatalog);
  const { wrapAdminAction, AdminDialog } = useAdminOverride();

  const bulkDeleteMutation = useSaveAction({
    mutationFn: async (ids: number[]) => {
      const res = await factoryApiRequest("POST", "/api/factory/containers/bulk-delete", { ids });
      return res.json();
    },
    invalidate: DELETED_CONTAINER_QUERIES,
    success: (data) => ({
      title: t("factory-containers.deleted"),
      description: t("factory-containers.containersAndAllLinked", {
        count: Number(data.deleted),
        deleted: String(data.deleted),
      }),
    }),
    onSaved: () => {
      onDeleted();
      onClose();
    },
    errorTitle: t("factory-containers.deleteFailed"),
  });

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(v) => {
          if (!v) onClose();
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="h-5 w-5" />
              {tNode("factory-containers.deleteContainers", { count: selectedIds.size })}
            </DialogTitle>
            <DialogDescription>
              {tNode("factory-containers.thisActionIs", {
                strong: <strong>{t("factory-containers.permanentAndCannotBe")}</strong>,
              })}
            </DialogDescription>
          </DialogHeader>
          <ForEachSelectedContainerSection />
          <DialogFooter>
            <Button variant="outline" onClick={onClose} disabled={bulkDeleteMutation.isPending}>
              {t("factory-containers.cancel")}
            </Button>
            <Button
              variant="destructive"
              disabled={bulkDeleteMutation.isPending}
              onClick={() =>
                wrapAdminAction(
                  () => bulkDeleteMutation.mutate(Array.from(selectedIds)),
                  t("factory-containers.bulkDeleteContainers")
                )
              }
              data-testid="button-confirm-bulk-delete"
            >
              {bulkDeleteMutation.isPending
                ? t("factory-containers.deleting")
                : t("factory-containers.deleteContainers2", {
                    count: selectedIds.size,
                    size: String(selectedIds.size),
                  })}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {AdminDialog}
    </>
  );
}

function ForEachSelectedContainerSection() {
  const { t } = useModuleTranslation(factoryContainersCatalog);
  return (
    <div className="py-2 space-y-2 text-sm text-muted-foreground">
      <p>{t("factory-containers.forEachSelectedContainer")}</p>
      <ul className="list-disc ps-5 space-y-1">
        <li>{t("factory-containers.daybookJournalEntries")}</li>
        <li>{t("factory-containers.vouchersAndAccountingEntries")}</li>
        <li>{t("factory-containers.fxAllocationRecords")}</li>
        <li>{t("factory-containers.mixBatchSourceLinks")}</li>
        <li>{t("factory-containers.offloadChargesAdditionalAnd")}</li>
        <li>{t("factory-containers.commissionRecords")}</li>
        <li>{t("factory-containers.rawStockEntries")}</li>
      </ul>
      <p className="text-destructive font-medium pt-1">{t("factory-containers.tipExportAllFirst")}</p>
    </div>
  );
}

// ── Reverse Offload Dialog ────────────────────────────────────────────────────

export function ReverseOffloadDialog({ container, onClose }: ReverseOffloadDialogProps) {
  const { t, tNode } = useModuleTranslation(factoryContainersCatalog);
  const { wrapAdminAction, AdminDialog } = useAdminOverride();

  const reverseOffloadMutation = useSaveAction({
    mutationFn: async (id: number) => {
      const res = await factoryApiRequest("POST", `/api/factory/containers/${id}/reverse-offload`, {});
      return res.json();
    },
    invalidate: [
      [API.factory.containers.path],
      [API.factory.rawStock.path],
      [API.vouchers.root.path],
      [API.factory.daybook.path],
    ],
    success: {
      title: t("factory-containers.offloadReversed"),
      description: t("factory-containers.containerIsBackTo"),
    },
    onSaved: () => onClose(),
    errorTitle: t("factory-containers.reversalFailed"),
  });

  return (
    <>
      <Dialog
        open={!!container}
        onOpenChange={(v) => {
          if (!v) onClose();
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t("factory-containers.reverseOffload")}</DialogTitle>
            <DialogDescription>
              {tNode("factory-containers.thisWillPermanentlyUndo", {
                containerNumber: <strong>{container?.containerNumber}</strong>,
              })}
            </DialogDescription>
          </DialogHeader>
          <TheFollowingOffloadDataSection />
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={onClose} data-testid="button-cancel-reverse-offload">
              {t("factory-containers.cancel")}
            </Button>
            <Button
              variant="destructive"
              onClick={() =>
                wrapAdminAction(
                  () => container && reverseOffloadMutation.mutate(container.id),
                  t("factory-containers.reverseOffload")
                )
              }
              disabled={reverseOffloadMutation.isPending}
              data-testid="button-confirm-reverse-offload"
            >
              <RotateCcw className="h-4 w-4 me-2" />
              {reverseOffloadMutation.isPending
                ? t("factory-containers.reversing")
                : t("factory-containers.reverseOffload")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {AdminDialog}
    </>
  );
}

function TheFollowingOffloadDataSection() {
  const { t, tNode } = useModuleTranslation(factoryContainersCatalog);
  return (
    <div className="py-2 space-y-2 text-sm text-muted-foreground">
      <p>{t("factory-containers.theFollowingOffloadData")}</p>
      <ul className="list-disc ps-5 space-y-1">
        <li>{t("factory-containers.rawStockEntryFrom")}</li>
        <li>{t("factory-containers.commissionRecordAndDaybook")}</li>
        <li>{t("factory-containers.freightOtherChargesAnd")}</li>
        <li>{t("factory-containers.dutyAmountAndStatus")}</li>
        <li>{t("factory-containers.mixBatchSourceAllocations")}</li>
        <li>{t("factory-containers.allAccountingJournalVouchers")}</li>
        <li>{t("factory-containers.allRelatedDaybookEntries")}</li>
      </ul>
      <p className="text-foreground font-medium pt-1">
        {tNode("factory-containers.theContainerReturnsTo", { em: <em>{t("factory-containers.not")}</em> })}
      </p>
    </div>
  );
}
