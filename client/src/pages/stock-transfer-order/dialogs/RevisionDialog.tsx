/**
 * RevisionDialog — extracted from StockTransferOrder.tsx during the Phase 4 split.
 *
 * Props are the parent-scope bindings the block referenced; they were
 * discovered from compiler errors rather than guessed.
 */
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { GitBranch } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { type RevisionChange, RevisionChangeRows } from "@/components/stock-transfer/RevisionChangeRows";
import type { StockTransferRevision } from "../../stocktransferorder/types";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockTransferOrderCatalog } from "@/i18n/catalog/stock-transfer-order";

export function RevisionDialog({
  computeRevisionItems,
  confirmSaveAsRevision,
  isSavingRevision,
  revisionDialogOpen,
  revisionNote,
  revisions,
  setRevisionDialogOpen,
  setRevisionNote,
}: {
  computeRevisionItems: () => {
    stockItemId: number;
    stockItemName: string;
    sourceLocationId: number | null;
    sourceLocationName: string;
    originalQuantity: number;
    delta: number;
    newQuantity: number;
  }[];
  confirmSaveAsRevision: () => Promise<void>;
  isSavingRevision: boolean;
  revisionDialogOpen: boolean;
  revisionNote: string;
  revisions: StockTransferRevision[];
  setRevisionDialogOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setRevisionNote: React.Dispatch<React.SetStateAction<string>>;
}) {
  const { t, tNode } = useModuleTranslation(stockTransferOrderCatalog);
  return (
    <Dialog open={revisionDialogOpen} onOpenChange={setRevisionDialogOpen}>
      <DialogContent className="sm:max-w-[420px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <GitBranch className="h-4 w-4" />
            {t("stock-transfer-order.saveAsRevision")}
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            {tNode("stock-transfer-order.thisWillUpdateThe", {
              strong: <strong>{t("stock-transfer-order.and")}</strong>,
              strong2: <strong>{tNode("stock-transfer-order.rev2", { value: revisions.length + 1 })}</strong>,
            })}
          </p>
          {(() => {
            const items = computeRevisionItems();
            return items.length === 0 ? (
              <p className="text-sm text-warning-soft-foreground bg-warning-soft rounded-md px-3 py-2">
                {t("stock-transfer-order.noDifferencesDetectedCompared")}
              </p>
            ) : (
              <div className="border rounded-md overflow-hidden text-sm">
                <RevisionChangesTable items={items} />
              </div>
            );
          })()}
          <div className="space-y-1.5">
            <Label htmlFor="revision-note">{t("stock-transfer-order.noteOptional")}</Label>
            <Textarea
              id="revision-note"
              placeholder={t("stock-transfer-order.whyWasThisRevised")}
              value={revisionNote}
              onChange={(e) => setRevisionNote(e.target.value)}
              rows={2}
              data-testid="input-revision-note"
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setRevisionDialogOpen(false)} disabled={isSavingRevision}>
            {t("stock-transfer-order.cancel")}
          </Button>
          <Button
            onClick={voidAsync(confirmSaveAsRevision)}
            disabled={isSavingRevision || computeRevisionItems().length === 0}
            data-testid="button-confirm-revision"
          >
            {isSavingRevision ? t("stock-transfer-order.saving") : t("stock-transfer-order.saveRevision")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RevisionChangesTable({ items }: { items: RevisionChange[] }) {
  const { t } = useModuleTranslation(stockTransferOrderCatalog);
  return (
    <MobileCardsTable className="w-full">
      <thead className="bg-muted/50">
        <tr>
          <th className="text-start p-2 font-medium">{t("stock-transfer-order.item")}</th>
          <th className="text-end p-2 font-medium">{t("stock-transfer-order.was")}</th>
          <th className="text-end p-2 font-medium">{t("stock-transfer-order.change")}</th>
          <th className="text-end p-2 font-medium">{t("stock-transfer-order.now")}</th>
        </tr>
      </thead>
      <RevisionChangeRows items={items} />
    </MobileCardsTable>
  );
}
