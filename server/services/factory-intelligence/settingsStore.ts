/** Switches and assumptions of the Factory intelligence features, one audited row per Factory company. */
import { and, desc, eq } from "drizzle-orm";
import { factoryIntelligenceSettingEvents, factoryIntelligenceSettings } from "@shared/schema";
import {
  INTELLIGENCE_FEATURES,
  intelligenceFlags,
  normalizeSwitches,
  type IntelligenceSwitches,
} from "@shared/factoryIntelligence/features";
import { normalizeConfig, type IntelligenceConfig } from "@shared/factoryIntelligence/config";
import { db } from "../../db";

export interface IntelligenceState {
  switches: IntelligenceSwitches;
  config: IntelligenceConfig;
  revision: number;
  updatedBy: string | null;
  updatedAt: string | null;
}

export interface SettingChange {
  field: string;
  from: unknown;
  to: unknown;
}

export interface IntelligenceActor {
  userId: string;
  username: string;
}

type StoredRow = typeof factoryIntelligenceSettings.$inferSelect;

function toState(row: StoredRow | undefined): IntelligenceState {
  return {
    switches: normalizeSwitches(row?.switches),
    config: normalizeConfig(row?.config),
    revision: row?.revision ?? 0,
    updatedBy: row?.updatedBy ?? null,
    updatedAt: row?.updatedAt.toISOString() ?? null,
  };
}

export async function loadIntelligenceState(companyId: number): Promise<IntelligenceState> {
  const [row] = await db
    .select()
    .from(factoryIntelligenceSettings)
    .where(eq(factoryIntelligenceSettings.companyId, companyId))
    .limit(1);
  return toState(row);
}

export async function loadIntelligenceFlags(companyId: number): Promise<Record<string, boolean>> {
  const { switches, config } = await loadIntelligenceState(companyId);
  return intelligenceFlags(switches, config.ownerDashboard.allowAdmins);
}

/** Every switch and assumption that differs, named so the history reads without the JSON. */
export function describeChanges(
  before: Pick<IntelligenceState, "switches" | "config">,
  after: Pick<IntelligenceState, "switches" | "config">
): SettingChange[] {
  const changes: SettingChange[] = [];
  for (const feature of INTELLIGENCE_FEATURES) {
    const from = before.switches[feature.key];
    const to = after.switches[feature.key];
    if (from !== to) changes.push({ field: feature.label, from: from ? "ON" : "OFF", to: to ? "ON" : "OFF" });
  }
  for (const section of Object.keys(after.config) as (keyof IntelligenceConfig)[]) {
    const from = before.config[section] as Record<string, unknown>;
    const to = after.config[section] as Record<string, unknown>;
    for (const key of Object.keys(to)) {
      if (JSON.stringify(from[key]) !== JSON.stringify(to[key]))
        changes.push({ field: `${section}.${key}`, from: from[key], to: to[key] });
    }
  }
  return changes;
}

export type SaveResult = { conflict: true } | { conflict: false; state: IntelligenceState };

export async function saveIntelligenceSettings(input: {
  companyId: number;
  actor: IntelligenceActor;
  expectedRevision: number;
  action: "save" | "enable_all" | "disable_all" | "reset";
  switches: IntelligenceSwitches;
  config: IntelligenceConfig;
}): Promise<SaveResult> {
  const { companyId, actor, expectedRevision, action, switches, config } = input;
  return db.transaction(async (tx) => {
    await tx.insert(factoryIntelligenceSettings).values({ companyId }).onConflictDoNothing();
    const [current] = await tx
      .select()
      .from(factoryIntelligenceSettings)
      .where(eq(factoryIntelligenceSettings.companyId, companyId))
      .for("update");
    if (!current || current.revision !== expectedRevision) return { conflict: true };
    const before = toState(current);
    const changes = describeChanges(before, { switches, config });
    if (changes.length === 0) return { conflict: false, state: before };
    const [saved] = await tx
      .update(factoryIntelligenceSettings)
      .set({ switches, config, revision: current.revision + 1, updatedBy: actor.username, updatedAt: new Date() })
      .where(
        and(
          eq(factoryIntelligenceSettings.companyId, companyId),
          eq(factoryIntelligenceSettings.revision, expectedRevision)
        )
      )
      .returning();
    await tx
      .insert(factoryIntelligenceSettingEvents)
      .values({ companyId, action, changedBy: actor.userId, changedByName: actor.username, changes });
    return { conflict: false, state: toState(saved) };
  });
}

export async function loadSettingHistory(companyId: number, limit = 100) {
  return db
    .select({
      id: factoryIntelligenceSettingEvents.id,
      action: factoryIntelligenceSettingEvents.action,
      changedByName: factoryIntelligenceSettingEvents.changedByName,
      changes: factoryIntelligenceSettingEvents.changes,
      createdAt: factoryIntelligenceSettingEvents.createdAt,
    })
    .from(factoryIntelligenceSettingEvents)
    .where(eq(factoryIntelligenceSettingEvents.companyId, companyId))
    .orderBy(desc(factoryIntelligenceSettingEvents.createdAt), desc(factoryIntelligenceSettingEvents.id))
    .limit(limit);
}
