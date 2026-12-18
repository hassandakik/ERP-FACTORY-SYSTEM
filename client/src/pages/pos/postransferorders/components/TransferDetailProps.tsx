// Extracted from ./EditableTransferDetailSection.tsx
import { useEditableTransferDetailState } from "./useEditableTransferDetailState";

export type TransferDetailProps = Pick<
  ReturnType<typeof useEditableTransferDetailState>,
  | "addExtraItem"
  | "deltaRefs"
  | "deltas"
  | "extraItems"
  | "focusRelative"
  | "getDeltaNum"
  | "hasChanges"
  | "myItems"
  | "normalizeDelta"
  | "openPanel"
  | "panelActiveIdx"
  | "panelMatches"
  | "panelOpen"
  | "panelSearch"
  | "removeExtra"
  | "searchBarRef"
  | "setDeltaVal"
  | "setPanelActiveIdx"
  | "setPanelOpen"
  | "setPanelSearch"
  | "totalItems"
  | "updateExtraQty"
>;
