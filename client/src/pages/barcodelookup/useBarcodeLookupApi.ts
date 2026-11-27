// Extracted from ./useBarcodeLookupModel.tsx
import { useQueryClient } from "@tanstack/react-query";
import { useAppMode } from "@/contexts/AppModeContext";
import { getApiRequest } from "@/lib/factoryApi";

export function useBarcodeLookupApi() {
  const queryClient = useQueryClient();
  const appMode = useAppMode();
  const modeApiRequest = getApiRequest(appMode);
  return { queryClient, modeApiRequest };
}
