/** What the pages save: page layouts, what-if scenarios, analytical targets, counts and stock reviews. */
import { z } from "zod";
import { SIMULATOR_SCOPES } from "./breakEven";
import { NAMED_PERIODS } from "./calendar";

const ids = z.array(z.string().min(1).max(80)).max(200);
export const REFRESH_SECONDS = [0, 30, 60, 300, 900] as const;

export const preferencesSchema = z.strictObject({
  /** KPI cards and sections in the user's order; anything not listed follows in the default order. */
  order: ids,
  hidden: ids,
  collapsed: ids,
  wide: ids,
  /** The period the page opens with. */
  period: z.enum(NAMED_PERIODS),
  refreshSeconds: z.union(REFRESH_SECONDS.map((seconds) => z.literal(seconds))),
});
export type IntelligencePreferences = z.infer<typeof preferencesSchema>;
export const DEFAULT_PREFERENCES: IntelligencePreferences = {
  order: [],
  hidden: [],
  collapsed: [],
  wide: [],
  period: "today",
  refreshSeconds: 0,
};

const change = z.number().finite().min(-100).max(1000);
const simulatorSchema = z.strictObject({
  changes: z
    .array(
      z.strictObject({
        scope: z.enum(SIMULATOR_SCOPES),
        key: z.string().max(300),
        percent: change,
        amount: z.number().finite().min(-1_000_000).max(1_000_000),
        quantityPercent: change,
      })
    )
    .max(200),
  materialPercent: change,
  laborPercent: change,
  expensePercent: change,
  fxPercent: change.default(0),
});
const breakEvenSchema = z.strictObject({ fixedPercent: change, valuePercent: change, variablePercent: change });
export type BreakEvenScenario = z.infer<typeof breakEvenSchema>;

const overridesSchema = z.record(z.string().min(3).max(200), z.number().int().min(0).max(1_000_000));
const planningSchema = z.strictObject({
  companyIds: z.array(z.number().int().positive()).max(50),
  demandDays: z.union([z.literal(7), z.literal(30), z.literal(60), z.literal(90), z.literal(180), z.literal(365)]),
  coverageDays: z.number().int().min(1).max(3650),
  safetyDays: z.number().int().min(0).max(3650),
  leadTimeDays: z.number().int().min(0).max(3650),
  capacityKgPerDay: z.number().finite().min(0).max(1_000_000_000).nullable(),
  overrides: overridesSchema,
});
export type PlanningScenario = z.infer<typeof planningSchema>;

/** Features that can save what-if scenarios, and what one holds. */
export const SCENARIO_SCHEMAS = {
  "price-simulator": simulatorSchema,
  "break-even": breakEvenSchema,
  "production-planning": planningSchema,
} as const;
export type ScenarioFeature = keyof typeof SCENARIO_SCHEMAS;
export const SCENARIO_FEATURES = Object.keys(SCENARIO_SCHEMAS) as [ScenarioFeature, ...ScenarioFeature[]];
export const scenarioPayloadSchema = z.union([simulatorSchema, breakEvenSchema, planningSchema]);
export const scenarioNameSchema = z.string().trim().min(1).max(120);

export interface SavedScenario<T = unknown> {
  id: number;
  name: string;
  payload: T;
  createdByName: string;
  updatedAt: string;
}

/** The planning choices as one query value; unknown or broken input is refused, never guessed. */
export function parsePlanning(text: string): PlanningScenario | null {
  try {
    const parsed = planningSchema.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

const isoDate = z.iso.date();
const optionalAmount = z.number().finite().min(0).max(1_000_000_000).nullable();
export const TARGET_DIMENSIONS = [
  "factory",
  "item",
  "category",
  "grade",
  "worker",
  "machine",
  "department",
  "mix_batch",
] as const;
export const TARGET_PERIODS = ["hour", "day", "week", "month"] as const;
export const targetSchema = z
  .strictObject({
    dimension: z.enum(TARGET_DIMENSIONS),
    dimensionKey: z.string().trim().max(300),
    period: z.enum(TARGET_PERIODS),
    targetKg: optionalAmount,
    targetBales: optionalAmount,
    effectiveFrom: isoDate,
    effectiveTo: isoDate.nullable(),
  })
  .refine((row) => row.targetKg !== null || row.targetBales !== null, "Enter a KG or bales target")
  .refine((row) => (row.dimension === "factory") === (row.dimensionKey === ""), "Choose what the target is for")
  .refine(
    (row) => row.effectiveTo === null || row.effectiveTo >= row.effectiveFrom,
    "The end date is before the start"
  );
export type TargetInput = z.infer<typeof targetSchema>;

export const OBSERVATION_SUBJECTS = ["raw_material", "table_balance", "finished_stock"] as const;
export const observationSchema = z
  .strictObject({
    subject: z.enum(OBSERVATION_SUBJECTS),
    observedOn: isoDate,
    quantityKg: optionalAmount,
    bales: z.number().int().min(0).max(100_000_000).nullable(),
    value: optionalAmount,
    note: z.string().trim().max(500).nullable(),
  })
  .refine(
    (row) => row.quantityKg !== null || row.bales !== null || row.value !== null,
    "Enter the KG, bales or value that was counted"
  );
export type ObservationInput = z.infer<typeof observationSchema>;

export const stockReviewSchema = z.strictObject({
  articleCode: z.string().trim().min(1).max(200),
  confirmed: z.boolean(),
  note: z.string().trim().max(500).nullable(),
});
export type StockReviewInput = z.infer<typeof stockReviewSchema>;
