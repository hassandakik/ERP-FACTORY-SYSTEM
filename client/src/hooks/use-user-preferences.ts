import { useQuery } from "@tanstack/react-query";
import { sessionKeys } from "@/lib/queryKeys";
import { apiRequest } from "@/lib/queryClient";
import { useLocation } from "wouter";
import { useSaveAction, shownOnScreen } from "@/hooks/use-save-action";

export interface UserPrefs {
  dateFormat?: string;
  preferredCurrency?: string | null;
  showProfitComparisonOnPOS?: boolean;
  showChatWidget?: boolean;
  showNotesPanel?: boolean;
  factoryNetPositionValuationMode?: "cost" | "selling";
  factoryMhdViewDefault?: boolean;
}

export function useUserPreferences() {
  const [location] = useLocation();
  const isLogin = location === "/login";

  const { data, isLoading } = useQuery<UserPrefs>({
    queryKey: sessionKeys.userPreferences(),
    enabled: !isLogin,
    staleTime: 30_000,
  });

  const mutation = useSaveAction({
    mutationFn: (patch: Partial<UserPrefs>) => apiRequest("PUT", "/api/user-preferences", patch),
    invalidate: [sessionKeys.userPreferences()],
    waitForRefresh: true,
    errorTitle: shownOnScreen,
  });

  return {
    prefs: data,
    isLoading,
    updatePref: (patch: Partial<UserPrefs>) => mutation.mutate(patch),
    /** Same write as updatePref, awaited, for sections that save on an explicit Save button. */
    savePrefs: (patch: Partial<UserPrefs>) => mutation.mutateAsync(patch),
    isPending: mutation.isPending,
  };
}
