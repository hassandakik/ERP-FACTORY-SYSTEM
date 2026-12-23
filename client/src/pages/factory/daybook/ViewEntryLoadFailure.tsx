import { DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ErrorState } from "@/components/ui/page-state";
import { DaybookEntryAmount } from "./DaybookEntryAmount";
import { formatTxType } from "./daybookUtils";
import type { DaybookEntry } from "./types";

/** An entry whose source record could not be read: what the daybook itself knows, and another try. */
export function ViewEntryLoadFailure({
  entry,
  formatDisplayDate,
  onRetry,
}: {
  entry: DaybookEntry;
  formatDisplayDate: (d: string) => string;
  onRetry: () => void;
}) {
  return (
    <>
      <DialogHeader>
        <DialogTitle>{formatTxType(entry.txType)}</DialogTitle>
        <DialogDescription>{formatDisplayDate(entry.txDate + "T00:00:00")}</DialogDescription>
      </DialogHeader>
      <DaybookEntryAmount entry={entry} />
      <ErrorState onAction={onRetry} actionLabel="Try again" />
    </>
  );
}
