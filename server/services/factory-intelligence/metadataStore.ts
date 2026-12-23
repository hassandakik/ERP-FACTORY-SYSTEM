/** The non-posting records of the intelligence pages. Nothing else in the system reads these tables. */
import { and, asc, desc, eq, sql } from "drizzle-orm";
import {
  factoryIntelligenceObservations,
  factoryIntelligencePreferences,
  factoryIntelligenceScenarios,
  factoryIntelligenceStockReviews,
  factoryIntelligenceTargets,
} from "@shared/schema";
import type { IntelligenceFeatureKey } from "@shared/factoryIntelligence/features";
import {
  DEFAULT_PREFERENCES,
  type IntelligencePreferences,
  type ObservationInput,
  preferencesSchema,
  type ScenarioFeature,
  type StockReviewInput,
  type TargetInput,
} from "@shared/factoryIntelligence/requests";
import { db } from "../../db";
import { type AuditEvent, writeAuditEvent } from "../audit";
import type { IntelligenceActor } from "./settingsStore";

interface Owner {
  companyId: number;
  actor: IntelligenceActor;
}
export const MAX_SCENARIOS = 200;

function audit(
  { companyId, actor }: Owner,
  tableName: string,
  recordId: number,
  action: AuditEvent["action"],
  changes: object
) {
  return writeAuditEvent({
    userId: actor.userId,
    username: actor.username,
    companyId,
    action,
    tableName,
    recordId,
    changes: { values: { new: changes } },
  });
}

export async function loadPreferences(owner: Owner, feature: IntelligenceFeatureKey): Promise<IntelligencePreferences> {
  const table = factoryIntelligencePreferences;
  const [row] = await db
    .select({ preferences: table.preferences })
    .from(table)
    .where(and(eq(table.companyId, owner.companyId), eq(table.userId, owner.actor.userId), eq(table.feature, feature)));
  const parsed = preferencesSchema.safeParse(row?.preferences);
  return parsed.success ? parsed.data : DEFAULT_PREFERENCES;
}

export async function savePreferences(owner: Owner, feature: string, preferences: IntelligencePreferences) {
  const table = factoryIntelligencePreferences;
  await db
    .insert(table)
    .values({ companyId: owner.companyId, userId: owner.actor.userId, feature, preferences })
    .onConflictDoUpdate({
      target: [table.companyId, table.userId, table.feature],
      set: { preferences, updatedAt: new Date() },
    });
  return preferences;
}

const scenarioFields = {
  id: factoryIntelligenceScenarios.id,
  name: factoryIntelligenceScenarios.name,
  payload: factoryIntelligenceScenarios.payload,
  createdByName: factoryIntelligenceScenarios.createdByName,
  updatedAt: factoryIntelligenceScenarios.updatedAt,
};

export async function listScenarios(companyId: number, feature: ScenarioFeature) {
  const table = factoryIntelligenceScenarios;
  return db
    .select(scenarioFields)
    .from(table)
    .where(and(eq(table.companyId, companyId), eq(table.feature, feature)))
    .orderBy(asc(sql`lower(${table.name})`))
    .limit(MAX_SCENARIOS);
}

function duplicateName(error: unknown): boolean {
  const cause = (error as { cause?: { code?: string } })?.cause;
  return (error as { code?: string })?.code === "23505" || cause?.code === "23505";
}

type ScenarioResult =
  { row: Awaited<ReturnType<typeof listScenarios>>[number] } | { problem: "duplicate" | "missing" | "full" };

export async function createScenario(
  owner: Owner,
  feature: ScenarioFeature,
  input: { name: string; payload: unknown }
): Promise<ScenarioResult> {
  if ((await listScenarios(owner.companyId, feature)).length >= MAX_SCENARIOS) return { problem: "full" };
  try {
    const [row] = await db
      .insert(factoryIntelligenceScenarios)
      .values({
        companyId: owner.companyId,
        feature,
        ...input,
        createdBy: owner.actor.userId,
        createdByName: owner.actor.username,
      })
      .returning(scenarioFields);
    return { row };
  } catch (error) {
    if (duplicateName(error)) return { problem: "duplicate" };
    throw error;
  }
}

const scenarioIs = (companyId: number, feature: ScenarioFeature, id: number) =>
  and(
    eq(factoryIntelligenceScenarios.companyId, companyId),
    eq(factoryIntelligenceScenarios.feature, feature),
    eq(factoryIntelligenceScenarios.id, id)
  );

export async function updateScenario(
  owner: Owner,
  feature: ScenarioFeature,
  id: number,
  input: { name?: string; payload?: unknown }
): Promise<ScenarioResult> {
  try {
    const [row] = await db
      .update(factoryIntelligenceScenarios)
      .set({ ...input, updatedAt: new Date() })
      .where(scenarioIs(owner.companyId, feature, id))
      .returning(scenarioFields);
    return row ? { row } : { problem: "missing" };
  } catch (error) {
    if (duplicateName(error)) return { problem: "duplicate" };
    throw error;
  }
}

export async function deleteScenario(owner: Owner, feature: ScenarioFeature, id: number): Promise<boolean> {
  const [row] = await db
    .delete(factoryIntelligenceScenarios)
    .where(scenarioIs(owner.companyId, feature, id))
    .returning(scenarioFields);
  if (row) await audit(owner, "factory_intelligence_scenarios", id, "delete", { feature, name: row.name });
  return !!row;
}

export async function listTargets(companyId: number) {
  const table = factoryIntelligenceTargets;
  return db
    .select()
    .from(table)
    .where(eq(table.companyId, companyId))
    .orderBy(asc(table.dimension), asc(table.dimensionKey), desc(table.effectiveFrom), desc(table.id))
    .limit(1000);
}

const text = (value: number | null) => (value === null ? null : String(value));

export async function addTarget(owner: Owner, input: TargetInput) {
  const [row] = await db
    .insert(factoryIntelligenceTargets)
    .values({
      ...input,
      targetKg: text(input.targetKg),
      targetBales: text(input.targetBales),
      companyId: owner.companyId,
      createdBy: owner.actor.username,
    })
    .returning();
  await audit(owner, "factory_intelligence_targets", row.id, "create", input);
  return row;
}

export async function deleteTarget(owner: Owner, id: number): Promise<boolean> {
  const table = factoryIntelligenceTargets;
  const [row] = await db
    .delete(table)
    .where(and(eq(table.companyId, owner.companyId), eq(table.id, id)))
    .returning();
  if (row) await audit(owner, "factory_intelligence_targets", id, "delete", row);
  return !!row;
}

export async function addObservation(owner: Owner, input: ObservationInput) {
  const [row] = await db
    .insert(factoryIntelligenceObservations)
    .values({
      ...input,
      quantityKg: text(input.quantityKg),
      value: text(input.value),
      companyId: owner.companyId,
      createdBy: owner.actor.userId,
      createdByName: owner.actor.username,
    })
    .returning();
  await audit(owner, "factory_intelligence_observations", row.id, "create", input);
  return row;
}

export async function deleteObservation(owner: Owner, id: number): Promise<boolean> {
  const table = factoryIntelligenceObservations;
  const [row] = await db
    .delete(table)
    .where(and(eq(table.companyId, owner.companyId), eq(table.id, id)))
    .returning();
  if (row) await audit(owner, "factory_intelligence_observations", id, "delete", row);
  return !!row;
}

export async function saveStockReview(owner: Owner, input: StockReviewInput) {
  const table = factoryIntelligenceStockReviews;
  const review = {
    confirmed: input.confirmed,
    note: input.note,
    reviewedBy: owner.actor.userId,
    reviewedByName: owner.actor.username,
    reviewedAt: new Date(),
  };
  const [row] = await db
    .insert(table)
    .values({ companyId: owner.companyId, articleCode: input.articleCode, ...review })
    .onConflictDoUpdate({ target: [table.companyId, table.articleCode], set: review })
    .returning();
  await audit(owner, "factory_intelligence_stock_reviews", row.id, "update", input);
  return row;
}
