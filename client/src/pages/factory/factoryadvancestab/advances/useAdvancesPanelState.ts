// Extracted from ./AdvancesPanel.tsx to keep that module under the source-size cap.
import type { useAdvancesModel } from "./useAdvancesModel";

export function useAdvancesPanelState({ model }: { model: ReturnType<typeof useAdvancesModel> }) {
  return model;
}
