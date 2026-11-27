/** User-controlled, company-specific push mutes never suppress the in-app inbox. */
export interface PushMutePreferences {
  muteAll: boolean;
  muteErp: boolean;
  muteFactory: boolean;
}

export const DEFAULT_PUSH_MUTE_PREFERENCES: PushMutePreferences = {
  muteAll: false,
  muteErp: false,
  muteFactory: false,
};

export function isWebPushMuted(eventType: string, preferences: PushMutePreferences | null | undefined): boolean {
  return Boolean(
    preferences?.muteAll ||
    (preferences?.muteErp && eventType.startsWith("ERP_")) ||
    (preferences?.muteFactory && eventType.startsWith("FACTORY_"))
  );
}
