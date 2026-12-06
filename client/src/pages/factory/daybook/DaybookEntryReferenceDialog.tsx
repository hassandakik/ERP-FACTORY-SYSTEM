import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatTxType } from "./daybookUtils";
import type { FactoryDaybookModel } from "./useFactoryDaybookModel";

/** Allow transaction identification without loading financial details, balances or allocations. */
export function DaybookEntryReferenceDialog({ model }: { model: FactoryDaybookModel }) {
  const { viewEntry: entry } = model;
  return (
    <Dialog
      open={entry !== null}
      onOpenChange={(open) => {
        if (!open) model.setViewEntry(null);
      }}
    >
      <DialogContent data-testid="dialog-view-entry">
        {entry && (
          <DialogHeader>
            <DialogTitle>{formatTxType(entry.txType)}</DialogTitle>
            <DialogDescription>
              {model.formatDisplayDate(entry.txDate + "T00:00:00")}
              {entry.voucherNumber && <> · {entry.voucherNumber}</>}
            </DialogDescription>
          </DialogHeader>
        )}
      </DialogContent>
    </Dialog>
  );
}
