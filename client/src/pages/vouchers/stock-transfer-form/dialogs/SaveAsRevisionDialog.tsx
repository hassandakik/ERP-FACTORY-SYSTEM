/**
 * SaveAsRevisionDialog — extracted from StockTransferForm.tsx during the Phase 4 split.
 *
 * Props are the parent-scope bindings the block referenced; they were
 * discovered from compiler errors rather than guessed.
 */
import { type RevisionChange, RevisionChangeRows } from "@/components/stock-transfer/RevisionChangeRows";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { GitBranch } from "lucide-react";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog } from "@/i18n/catalog/vouchers";

export function SaveAsRevisionDialog({
  computeTransferRevisionItems,
  confirmTransferSaveAsRevision,
  isTransferSavingRevision,
  setTransferRevisionDialogOpen,
  setTransferRevisionNote,
  transferRevisionDialogOpen,
  transferRevisionNote,
  transferRevisions,
}: {
  computeTransferRevisionItems: () => {
    stockItemId: number;
    stockItemName: string;
    sourceLocationId: number | null;
    sourceLocationName: string;
    originalQuantity: number;
    delta: number;
    newQuantity: number;
  }[];
  confirmTransferSaveAsRevision: () => Promise<void>;
  isTransferSavingRevision: boolean;
  setTransferRevisionDialogOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setTransferRevisionNote: React.Dispatch<React.SetStateAction<string>>;
  transferRevisionDialogOpen: boolean;
  transferRevisionNote: string;
  transferRevisions: readonly unknown[];
}) {
  const { t, tNode } = useModuleTranslation(vouchersCatalog);
  return (
    <Dialog open={transferRevisionDialogOpen} onOpenChange={setTransferRevisionDialogOpen}>
      <DialogContent className="sm:max-w-[420px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <GitBranch className="h-4 w-4" />
            {t("vouchers.saveAsRevision")}
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            {tNode("vouchers.thisWillUpdateThe", {
              strong: <strong>{t("vouchers.and")}</strong>,
              strong2: <strong>{tNode("vouchers.rev3", { value: transferRevisions.length + 1 })}</strong>,
            })}
          </p>
          {(() => {
            const items = computeTransferRevisionItems();
            return items.length === 0 ? (
              <p className="text-sm status-warning rounded-md px-3 py-2">
                {t("vouchers.noDifferencesDetectedCompared")}
              </p>
            ) : (
              <div className="border rounded-md overflow-hidden text-sm">
                <RevisionChangesTable items={items} />
              </div>
            );
          })()}
          <div className="space-y-1.5">
            <Label htmlFor="transfer-revision-note">{t("vouchers.noteOptional")}</Label>
            <Textarea
              id="transfer-revision-note"
              placeholder={t("vouchers.whyWasThisRevised")}
              value={transferRevisionNote}
              onChange={(e) => setTransferRevisionNote(e.target.value)}
              rows={2}
              data-testid="input-transfer-revision-note"
            />
          </div>
        </div>
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => setTransferRevisionDialogOpen(false)}
            disabled={isTransferSavingRevision}
          >
            {t("vouchers.cancel")}
          </Button>
          <Button
            onClick={voidAsync(confirmTransferSaveAsRevision)}
            disabled={isTransferSavingRevision || computeTransferRevisionItems().length === 0}
            data-testid="button-confirm-transfer-revision"
          >
            {isTransferSavingRevision ? t("vouchers.saving") : t("vouchers.saveRevision")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RevisionChangesTable({ items }: { items: RevisionChange[] }) {
  const { t } = useModuleTranslation(vouchersCatalog);
  return (
    <MobileCardsTable className="w-full">
      <thead className="bg-muted/50">
        <tr>
          <th className="text-start p-2 font-medium">{t("vouchers.item")}</th>
          <th className="text-end p-2 font-medium">{t("vouchers.was")}</th>
          <th className="text-end p-2 font-medium">{t("vouchers.change")}</th>
          <th className="text-end p-2 font-medium">{t("vouchers.now")}</th>
        </tr>
      </thead>
      <RevisionChangeRows items={items} />
    </MobileCardsTable>
  );
}
