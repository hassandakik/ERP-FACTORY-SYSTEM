// Extracted from ./MixBatches.tsx
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { formatNumber } from "@/lib/formatNumber";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { useMixBatchesState } from "./useMixBatchesState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { mixbatchesCatalog } from "@/i18n/catalog/mixbatches";

export function MixBatchesDeleteDialog({
  deleteId,
  setDeleteId,
  deleteBatch,
  deleteMutation,
}: {
  deleteId: number | null;
  setDeleteId: Dispatch<SetStateAction<number | null>>;
  deleteBatch: ReturnType<typeof useMixBatchesState>["deleteBatch"];
  deleteMutation: ReturnType<typeof useMixBatchesState>["deleteMutation"];
}) {
  const { t, tNode } = useModuleTranslation(mixbatchesCatalog);
  return (
    <Dialog
      open={deleteId !== null}
      onOpenChange={(open) => {
        if (!open) setDeleteId(null);
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t("mixbatches.deleteBatch")}</DialogTitle>
          <DialogDescription>{t("mixbatches.permanentlyDelete")}</DialogDescription>
        </DialogHeader>
        {deleteBatch && (
          <div className="p-3 rounded-md bg-muted text-sm space-y-1">
            <p>
              <span className="text-muted-foreground">{t("mixbatches.batchLabel")}</span>{" "}
              <span className="font-medium">{deleteBatch.name || deleteBatch.batchCode}</span>
            </p>
            <p>
              <span className="text-muted-foreground">{t("mixbatches.totalWeightLabel")}</span>{" "}
              <span className="font-mono">
                {tNode("mixbatches.kgNote", {
                  totalWeightKg: formatNumber(parseFloat(deleteBatch.totalWeightKg || "0")),
                })}
              </span>
            </p>
            <p>
              <span className="text-muted-foreground">{t("mixbatches.statusLabel")}</span>{" "}
              <span className="font-medium">{deleteBatch.status}</span>
            </p>
          </div>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => setDeleteId(null)} data-testid="button-cancel-delete">
            {t("mixbatches.cancel")}
          </Button>
          <Button
            variant="destructive"
            onClick={() => deleteMutation.mutate()}
            disabled={deleteMutation.isPending}
            data-testid="button-confirm-delete"
          >
            {deleteMutation.isPending ? t("mixbatches.deleting") : t("mixbatches.deleteBatch")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
