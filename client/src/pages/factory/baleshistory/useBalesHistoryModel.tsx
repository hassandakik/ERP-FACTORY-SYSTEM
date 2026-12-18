import { type WeightEditBale } from "@/components/BaleWeightEditDialog";
import { useBalesHistoryDataModel } from "./useBalesHistoryDataModel";
import { useBalesHistoryRowActions } from "./useBalesHistoryRowActions";
import { useBalesHistorySummary } from "./useBalesHistorySummary";

/** The Bales History page model: loaded data and mutations, row actions and the grouped summary. */
export function useBalesHistoryModel() {
  const data = useBalesHistoryDataModel();
  const rowActions = useBalesHistoryRowActions(data);
  const summary = useBalesHistorySummary(data);
  const { recordChanges, setWeightEditBale } = data;

  return {
    ...data,
    ...rowActions,
    ...summary,
    setWeightEditBale: (bale: WeightEditBale | null) => {
      if (bale === null || recordChanges.allowed) setWeightEditBale(bale);
    },
    recordChangeReason: recordChanges.reason,
    canChangeExistingRecords: recordChanges.allowed,
  } as const;
}
