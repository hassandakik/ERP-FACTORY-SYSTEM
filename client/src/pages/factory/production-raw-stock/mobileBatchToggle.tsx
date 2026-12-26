// Extracted from ./MixBatchListMixBatchList.tsx
import { TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { ActionsTableHead } from "../shared/ActionsTableHead";
import { FactoryRawMessage } from "@/i18n/catalog/factory-raw";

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
      {showAllMixBatches ? (
        <FactoryRawMessage k="factory-raw.showLess" />
      ) : (
        <FactoryRawMessage
          k="factory-raw.showAllBatchesHidden"
          params={{
            count: String(matchingBatches.length),
            value: String(matchingBatches.length - BATCH_PREVIEW_COUNT),
          }}
        />
      )}
    </Button>
  );
}

export function renderTableHeader() {
  return (
    <TableHeader className="bg-muted/80 dark:bg-muted/70">
      <TableRow>
        <TableHead className="min-w-40">
          <FactoryRawMessage k="factory-raw.batchCode2" />
        </TableHead>
        <TableHead>
          <FactoryRawMessage k="factory-raw.name" />
        </TableHead>
        <TableHead className="min-w-32 whitespace-nowrap">
          <FactoryRawMessage k="factory-raw.date" />
        </TableHead>
        <TableHead className="min-w-32 text-end whitespace-nowrap">
          <FactoryRawMessage k="factory-raw.totalKg" />
        </TableHead>
        <TableHead className="min-w-36 text-end whitespace-nowrap">
          <FactoryRawMessage k="factory-raw.recordedCostKg" />
        </TableHead>
        <ActionsTableHead className="min-w-20" />
      </TableRow>
    </TableHeader>
  );
}
