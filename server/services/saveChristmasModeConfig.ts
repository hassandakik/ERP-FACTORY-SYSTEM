import { db } from "../db";
import { systemSettings } from "@shared/schema";
import {
  CHRISTMAS_MASTER_KEY,
  CHRISTMAS_ALLOWED_USERS_KEY,
  CHRISTMAS_VISUALS_KEY,
} from "./seasonalChristmasAccessPolicy";

interface SaveChristmasModeConfigInput {
  enabled: boolean;
  userIds: string[];
  body: {
    visuals?:
      | {
          intensity: "full" | "subtle" | "balanced";
          effects: {
            snowfall: boolean;
            santa: boolean;
            garlands: boolean;
            countdown: boolean;
            gifts: boolean;
            ambient: boolean;
          };
        }
      | undefined;
  };
}

export function saveChristmasModeConfig({ enabled, userIds, body }: SaveChristmasModeConfigInput) {
  return db.transaction(async (tx) => {
    await tx
      .insert(systemSettings)
      .values({ key: CHRISTMAS_MASTER_KEY, value: String(enabled) })
      .onConflictDoUpdate({
        target: systemSettings.key,
        set: { value: String(enabled), updatedAt: new Date() },
      });
    await tx
      .insert(systemSettings)
      .values({ key: CHRISTMAS_ALLOWED_USERS_KEY, value: JSON.stringify(userIds) })
      .onConflictDoUpdate({
        target: systemSettings.key,
        set: { value: JSON.stringify(userIds), updatedAt: new Date() },
      });
    // Optional for backward compatibility with old developer clients.
    if (body.visuals) {
      const value = JSON.stringify(body.visuals);
      await tx
        .insert(systemSettings)
        .values({ key: CHRISTMAS_VISUALS_KEY, value })
        .onConflictDoUpdate({
          target: systemSettings.key,
          set: { value, updatedAt: new Date() },
        });
    }
  });
}
