/**
 * ApproveRevisionDialog — extracted from StockTransferForm.tsx during the Phase 4 split.
 *
 * Props are the parent-scope bindings the block referenced; they were
 * discovered from compiler errors rather than guessed.
 */
import { formatQuantity } from "@/lib/format";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Loader2 } from "lucide-react";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog } from "@/i18n/catalog/vouchers";

interface RevisionItem {
  stockItemName?: string;
  delta?: string;
  originalQuantity?: string;
  newQuantity?: string;
}

interface Revision {
  id: number;
  revisionNumber?: number;
  sourceLocationName?: string;
  items?: RevisionItem[];
}

interface ApproveRevisionMutation {
  isPending: boolean;
  mutate: (revisionId: number) => void;
}

export function ApproveRevisionDialog({
  approveRevisionMutation,
  approveRevisionTarget,
  setApproveRevisionTarget,
  pendingRevisions = [],
}: {
  approveRevisionMutation: ApproveRevisionMutation;
  approveRevisionTarget: Revision | null;
  setApproveRevisionTarget: (target: Revision | null) => void;
  /**
   * Every revision still awaiting review. Approving one applies all of them,
   * so the dialog previews the whole set rather than just the clicked row.
   */
  pendingRevisions?: Revision[];
}) {
  const { t, tNode } = useModuleTranslation(vouchersCatalog);
  const revisionsToApply = approveRevisionTarget
    ? pendingRevisions.some((rev) => rev.id === approveRevisionTarget.id)
      ? pendingRevisions
      : [approveRevisionTarget]
    : [];
  const multiple = revisionsToApply.length > 1;

  return (
    <Dialog
      open={!!approveRevisionTarget}
      onOpenChange={(open) => {
        if (!open) setApproveRevisionTarget(null);
      }}
    >
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {multiple
              ? t("vouchers.approveRevisions", { count: String(revisionsToApply.length) })
              : t("vouchers.approveRevision")}
          </DialogTitle>
          <DialogDescription>
            {multiple ? t("vouchers.allPendingAdjustmentsOn") : t("vouchers.theFollowingQuantityChanges")}
          </DialogDescription>
        </DialogHeader>
        {revisionsToApply.map((revision) => (
          <div key={revision.id} className="space-y-1">
            {multiple && (
              <p className="text-xs font-medium text-muted-foreground">
                {tNode("vouchers.rev2", {
                  revisionNumber: revision.revisionNumber,
                  value: revision.sourceLocationName ? ` · ${revision.sourceLocationName}` : "",
                })}
              </p>
            )}
            <div className="table-responsive rounded-md border">
              <MobileCardsTable className="w-full text-sm">
                <thead className="bg-muted/40">
                  <tr>
                    <th className="text-start p-2 font-medium">{t("vouchers.item")}</th>
                    <th className="text-end p-2 font-medium">{t("vouchers.was")}</th>
                    <th className="text-end p-2 font-medium">{t("vouchers.change")}</th>
                    <th className="text-end p-2 font-medium">{t("vouchers.now")}</th>
                  </tr>
                </thead>
                <tbody>
                  {(revision.items ?? [])
                    .filter((item) => parseFloat(item.delta as string) !== 0)
                    .map((item, idx: number) => {
                      const delta = parseFloat(item.delta as string);
                      return (
                        <tr key={idx} className="border-t">
                          <td className="p-2 font-medium">{item.stockItemName}</td>
                          <td className="p-2 text-end font-mono text-muted-foreground">
                            {formatQuantity(parseFloat(item.originalQuantity as string), 0)}
                          </td>
                          <td
                            className={`p-2 text-end font-mono font-semibold ${delta > 0 ? "text-success-soft-foreground" : "text-destructive"}`}
                          >
                            {delta > 0 ? "+" : ""}
                            {formatQuantity(delta, 0)}
                          </td>
                          <td className="p-2 text-end font-mono font-semibold">
                            {formatQuantity(parseFloat(item.newQuantity as string), 0)}
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </MobileCardsTable>
            </div>
          </div>
        ))}
        <DialogFooter className="gap-2">
          <CancelButton setApproveRevisionTarget={setApproveRevisionTarget} />
          <Button
            type="button"
            variant="default"
            disabled={approveRevisionMutation.isPending}
            onClick={() => approveRevisionTarget && approveRevisionMutation.mutate(approveRevisionTarget.id)}
            data-testid="button-approve-revision-confirm"
          >
            {approveRevisionMutation.isPending ? (
              <>
                <Loader2 className="h-4 w-4 me-1.5 animate-spin" />
                {t("vouchers.applying")}
              </>
            ) : (
              t("vouchers.approveApply")
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CancelButton({ setApproveRevisionTarget }: { setApproveRevisionTarget: (target: Revision | null) => void }) {
  const { t } = useModuleTranslation(vouchersCatalog);
  return (
    <Button
      type="button"
      variant="outline"
      onClick={() => setApproveRevisionTarget(null)}
      data-testid="button-approve-revision-cancel"
    >
      {t("vouchers.cancel")}
    </Button>
  );
}
