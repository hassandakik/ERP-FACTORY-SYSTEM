// Extracted from ./useBarcodeLookupModel.tsx
import { useAdminOverride } from "@/hooks/use-admin-override";
import { useBarcodeLookupUiState } from "./useBarcodeLookupUiState";
import { useBarcodeLookupApi } from "./useBarcodeLookupApi";

export function useBarcodeLookupState() {
  const uiState = useBarcodeLookupUiState();
  const api = useBarcodeLookupApi();
  const { wrapAdminAction, AdminDialog } = useAdminOverride();
  return { ...uiState, ...api, wrapAdminAction, AdminDialog };
}
