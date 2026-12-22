import { Button } from "@/components/ui/button";
import { voidAsync } from "@/lib/voidAsync";
import { type Model } from "./StockTransferOrderView";

export function TransferDraftBanner({ model }: { model: Model }) {
  const { hasDraft, editVoucherId, editDataLoaded, discardDraft, restoreDraft } = model;
  if (!hasDraft) return null;
  return (
    <div
      className="flex items-center justify-between gap-3 rounded-md border border-warning-soft-border bg-warning-soft px-4 py-2 text-sm"
      data-testid="banner-draft-restore"
    >
      <span className="text-warning-soft-foreground">
        You have an unsaved draft. Restore it to continue where you left off.
      </span>
      <div className="flex gap-2 shrink-0">
        <Button size="sm" variant="outline" onClick={voidAsync(discardDraft)} data-testid="button-discard-draft">
          Discard
        </Button>
        <Button
          size="sm"
          disabled={!!editVoucherId && !editDataLoaded}
          onClick={voidAsync(restoreDraft)}
          data-testid="button-restore-draft"
        >
          Restore Draft
        </Button>
      </div>
    </div>
  );
}
