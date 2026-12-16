// Extracted from ./MixBatchListMixBatchList.tsx
import { TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { ActionsTableHead } from "../shared/ActionsTableHead";

export function renderButtonToggleShowAllBatchesMobile(
  setShowAllMixBatches: React.Dispatch<React.SetStateAction<boolean>>,
  showAllMixBatches: boolean,
  matchingBatches: import("./MixBatchListTypes").MixBatchRow[],
  BATCH_PREVIEW_COUNT: 15
) {
  return (
    <Button
      variant="outline"
      size="sm"
      onClick={() => setShowAllMixBatches(!showAllMixBatches)}
      data-testid="button-toggle-show-all-batches-mobile"
      className="w-full text-xs"
    >
      {showAllMixBatches
        ? "Show less"
        : `Show all ${matchingBatches.length} batches (${matchingBatches.length - BATCH_PREVIEW_COUNT} hidden)`}
    </Button>
  );
}

export function renderTableHeader() {
  return (
    <TableHeader className="bg-slate-100/80 dark:bg-slate-800/70">
      <TableRow>
        <TableHead className="min-w-40">Batch Code</TableHead>
        <TableHead>Name</TableHead>
        <TableHead className="min-w-32 whitespace-nowrap">Date</TableHead>
        <TableHead className="min-w-32 text-end whitespace-nowrap">Total (kg)</TableHead>
        <TableHead className="min-w-36 text-end whitespace-nowrap">Recorded Cost/kg</TableHead>
        <ActionsTableHead className="min-w-20" />
      </TableRow>
    </TableHeader>
  );
}
