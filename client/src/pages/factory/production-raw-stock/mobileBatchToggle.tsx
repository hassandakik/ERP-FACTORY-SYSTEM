// Extracted from ./MixBatchListMixBatchList.tsx
import { Button } from "@/components/ui/button";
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
      className="w-full"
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
