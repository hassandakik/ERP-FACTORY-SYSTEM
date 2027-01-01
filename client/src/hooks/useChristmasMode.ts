import { useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { sessionKeys } from "@/lib/queryKeys";
import { useSaveAction, shownOnScreen } from "@/hooks/use-save-action";
import { refreshLists } from "@/lib/refreshGroups";

const CHRISTMAS_MODE_API = "/api/seasonal/christmas-mode";
export const christmasModeQueryKey = sessionKeys.christmasMode();
const CHRISTMAS_ACTIVE_POLL_MS = 30_000;
const CHRISTMAS_IDLE_POLL_MS = 15 * 60_000;

export type ChristmasEffectKey = "snowfall" | "santa" | "garlands" | "countdown" | "gifts" | "ambient";
export type ChristmasVisualSettings = {
  intensity: "subtle" | "balanced" | "full";
  effects: Record<ChristmasEffectKey, boolean>;
};
export type ChristmasIntensity = ChristmasVisualSettings["intensity"];
export const defaultChristmasVisuals: ChristmasVisualSettings = {
  intensity: "balanced",
  effects: { snowfall: true, santa: true, garlands: true, countdown: true, gifts: true, ambient: true },
};

export type ChristmasModeSetting = {
  enabled: boolean;
  available?: boolean;
  preferenceEnabled?: boolean;
  visuals?: ChristmasVisualSettings | null;
};

/**
 * Per-user effective Christmas Mode flag (never exposes who else has access).
 * Every authenticated shell reads this to decide whether effects are visible.
 */
export function useChristmasMode(poll = false) {
  const settingQuery = useQuery<ChristmasModeSetting>({
    queryKey: christmasModeQueryKey,
    queryFn: async () => {
      const response = await apiRequest("GET", CHRISTMAS_MODE_API);
      return (await response.json()) as ChristmasModeSetting;
    },
    staleTime: 15_000,
    // Refetch on mount only when older than staleTime: the startup bootstrap
    // has just seeded this key, so the first shell mount needs no request.
    refetchOnMount: true,
    refetchOnWindowFocus: true,
    // Only users the Developer has granted the experience need a quick poll;
    // everyone else checks rarely (and on focus) instead of twice a minute all
    // year.
    refetchInterval: (query) => {
      if (!poll || (typeof document !== "undefined" && document.visibilityState !== "visible")) return false;
      const setting = query.state.data;
      return setting?.available || setting?.enabled ? CHRISTMAS_ACTIVE_POLL_MS : CHRISTMAS_IDLE_POLL_MS;
    },
  });

  const updateSetting = useSaveAction<ChristmasModeSetting, boolean>({
    mutationFn: async (enabled) => {
      const response = await apiRequest("PUT", CHRISTMAS_MODE_API, { enabled });
      return (await response.json()) as ChristmasModeSetting;
    },
    onSaved: (result) => {
      queryClient.setQueryData(christmasModeQueryKey, result);
      refreshLists([christmasModeQueryKey]);
    },
    errorTitle: shownOnScreen,
  });

  const updatePersonalPreference = useSaveAction<ChristmasModeSetting, boolean>({
    mutationFn: async (enabled) => {
      const response = await apiRequest("PUT", `${CHRISTMAS_MODE_API}/preference`, { enabled });
      return (await response.json()) as ChristmasModeSetting;
    },
    onSaved: (result) => {
      queryClient.setQueryData(christmasModeQueryKey, result);
      refreshLists([christmasModeQueryKey]);
    },
    errorTitle: shownOnScreen,
  });

  return { settingQuery, updateSetting, updatePersonalPreference };
}

const CHRISTMAS_MODE_CONFIG_API = "/api/seasonal/christmas-mode/config";
export const christmasModeConfigQueryKey = [CHRISTMAS_MODE_CONFIG_API] as const;

export type ChristmasModeConfiguration = {
  enabled: boolean;
  userIds: string[];
  visuals: ChristmasVisualSettings;
  users: Array<{ id: string; username: string }>;
};

/** Developer-only management. This hook is only mounted by Developer Settings. */
export function useChristmasModeConfiguration() {
  const configQuery = useQuery<ChristmasModeConfiguration>({
    queryKey: christmasModeConfigQueryKey,
    queryFn: async () => {
      const response = await apiRequest("GET", CHRISTMAS_MODE_CONFIG_API);
      return (await response.json()) as ChristmasModeConfiguration;
    },
    staleTime: 15_000,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
  });

  const saveConfig = useSaveAction<
    { enabled: boolean; userIds: string[]; visuals: ChristmasVisualSettings },
    { enabled: boolean; userIds: string[]; visuals: ChristmasVisualSettings }
  >({
    mutationFn: async (nextConfig) => {
      const response = await apiRequest("PUT", CHRISTMAS_MODE_CONFIG_API, nextConfig);
      return (await response.json()) as { enabled: boolean; userIds: string[]; visuals: ChristmasVisualSettings };
    },
    onSaved: (saved) => {
      queryClient.setQueryData<ChristmasModeConfiguration>(christmasModeConfigQueryKey, (old) =>
        old ? { ...old, enabled: saved.enabled, userIds: saved.userIds, visuals: saved.visuals } : old
      );
      // In particular, if the Developer selected their own account, the
      // snowfall and login layer react immediately without a page refresh.
      refreshLists([christmasModeQueryKey, christmasModeConfigQueryKey]);
    },
    errorTitle: shownOnScreen,
  });

  return { configQuery, saveConfig };
}
