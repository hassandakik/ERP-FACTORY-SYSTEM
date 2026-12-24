/** Analytical assumptions of the Factory intelligence features. None of them is read by any posting. */
import { z } from "zod";

const amount = z.number().finite().min(0).max(1_000_000_000);
const optionalAmount = amount.nullable();
const percent = z.number().finite().min(0).max(1000);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const days = z.number().int().min(1).max(3650);

export const EXPENSE_KINDS = ["electricity", "generator", "packaging", "other_direct", "indirect"] as const;
export type ExpenseKind = (typeof EXPENSE_KINDS)[number];
export const EXPENSE_KIND_LABELS: Record<ExpenseKind, string> = {
  electricity: "Electricity",
  generator: "Generator and diesel",
  packaging: "Packaging",
  other_direct: "Other direct costs",
  indirect: "Indirect expenses",
};

export const expenseRuleSchema = z.strictObject({
  accountId: z.number().int().positive(),
  kind: z.enum(EXPENSE_KINDS),
  behaviour: z.enum(["fixed", "variable", "mixed"]),
  /** Share of a mixed cost that moves with KG. */
  variablePercent: z.number().min(0).max(100),
});
export type ExpenseRule = z.infer<typeof expenseRuleSchema>;

const assumptionsSchema = z.strictObject({
  electricityPerKg: optionalAmount,
  generatorPerDay: optionalAmount,
  packagingPerBale: optionalAmount,
  otherDirectPerKg: optionalAmount,
  indirectPerMonth: optionalAmount,
});
export type ExpenseAssumptions = z.infer<typeof assumptionsSchema>;

export const intelligenceConfigSchema = z.strictObject({
  ownerDashboard: z.strictObject({ allowAdmins: z.boolean() }),
  pricing: z.strictObject({
    basis: z.enum(["production", "selling", "orders", "destination"]),
    destination: z.string().trim().max(200).nullable(),
    /** historical = the catalogue price recorded on the production day, where price history exists. */
    timing: z.enum(["current", "historical"]),
    includeWiperValue: z.boolean(),
  }),
  rawCost: z.strictObject({ basis: z.enum(["cumulative_rate", "bale_cost"]), includeWaste: z.boolean() }),
  schedule: z.strictObject({
    startMinute: z.number().int().min(0).max(1439),
    endMinute: z.number().int().min(1).max(1440),
    breakMinutes: z.number().int().min(0).max(720),
    /** 0 = Sunday … 6 = Saturday. */
    workdays: z.array(z.number().int().min(0).max(6)).min(1).max(7),
    holidays: z.array(isoDate).max(400),
    monthlyOperatingDays: z.number().int().min(1).max(31),
  }),
  expenses: z.strictObject({
    /** recent_average = the last 90 days of postings per working day, so a late bill does not distort a day. */
    allocation: z.enum(["recorded_date", "monthly_spread", "recent_average"]),
    rules: z.array(expenseRuleSchema).max(200),
    assumptions: assumptionsSchema,
  }),
  labor: z.strictObject({
    source: z.enum(["accrual", "payroll", "per_kg"]),
    perKg: optionalAmount,
    indirectDepartments: z.array(z.string().trim().min(1).max(100)).max(100),
    includeOfficeEmployees: z.boolean(),
    behaviour: z.enum(["fixed", "variable"]),
  }),
  targets: z.strictObject({
    dailyKg: optionalAmount,
    onTargetPercent: percent,
    nearTargetPercent: percent,
    historyDays: days,
  }),
  aging: z.strictObject({ bucketEnds: z.array(days).min(1).max(12) }),
  deadStock: z.strictObject({
    noDemandDays: days,
    ageDays: days,
    demandDays: days,
    coverageMonths: z.number().min(0.1).max(120),
    slowCoverageMonths: z.number().min(0.1).max(120),
    fastCoverageMonths: z.number().min(0.1).max(120),
    lowSellThroughPercent: percent,
    decliningPercent: percent,
    minimumHistoryDays: days,
  }),
  planning: z.strictObject({
    destinationCompanyIds: z.array(z.number().int().positive()).max(50),
    demandDays: z.union([z.literal(7), z.literal(30), z.literal(60), z.literal(90), z.literal(180), z.literal(365)]),
    coverageDays: days,
    safetyDays: z.number().int().min(0).max(3650),
    leadTimeDays: z.number().int().min(0).max(3650),
    capacityKgPerDay: optionalAmount,
  }),
  reconciliation: z.strictObject({ kgTolerance: amount, balesTolerance: amount, valueTolerance: amount }),
  alerts: z.strictObject({ wastePercent: percent, lowRawKg: optionalAmount, laborPerKg: optionalAmount }),
});
export type IntelligenceConfig = z.infer<typeof intelligenceConfigSchema>;

/** The factory presses Monday to Saturday, 7 AM to 5 PM (server pressingDailySchedule). */
export const DEFAULT_INTELLIGENCE_CONFIG: IntelligenceConfig = {
  ownerDashboard: { allowAdmins: false },
  pricing: { basis: "production", destination: null, timing: "current", includeWiperValue: false },
  rawCost: { basis: "cumulative_rate", includeWaste: true },
  schedule: {
    startMinute: 420,
    endMinute: 1020,
    breakMinutes: 0,
    workdays: [1, 2, 3, 4, 5, 6],
    holidays: [],
    monthlyOperatingDays: 26,
  },
  expenses: {
    allocation: "recorded_date",
    rules: [],
    assumptions: {
      electricityPerKg: null,
      generatorPerDay: null,
      packagingPerBale: null,
      otherDirectPerKg: null,
      indirectPerMonth: null,
    },
  },
  labor: { source: "accrual", perKg: null, indirectDepartments: [], includeOfficeEmployees: false, behaviour: "fixed" },
  targets: { dailyKg: null, onTargetPercent: 100, nearTargetPercent: 85, historyDays: 60 },
  aging: { bucketEnds: [7, 15, 30, 60, 90, 180, 365] },
  deadStock: {
    noDemandDays: 90,
    ageDays: 180,
    demandDays: 90,
    coverageMonths: 6,
    slowCoverageMonths: 3,
    fastCoverageMonths: 1,
    lowSellThroughPercent: 20,
    decliningPercent: 50,
    minimumHistoryDays: 30,
  },
  planning: {
    destinationCompanyIds: [],
    demandDays: 90,
    coverageDays: 45,
    safetyDays: 15,
    leadTimeDays: 30,
    capacityKgPerDay: null,
  },
  reconciliation: { kgTolerance: 1, balesTolerance: 0, valueTolerance: 1 },
  alerts: { wastePercent: 5, lowRawKg: null, laborPerKg: null },
};

type ConfigSection = keyof IntelligenceConfig;

/** Reads a stored config section by section: a section that no longer validates falls back to its default. */
export function normalizeConfig(stored: unknown): IntelligenceConfig {
  const source = stored && typeof stored === "object" ? (stored as Record<string, unknown>) : {};
  const merged = Object.fromEntries(
    (Object.keys(DEFAULT_INTELLIGENCE_CONFIG) as ConfigSection[]).map((section) => {
      const parsed = intelligenceConfigSchema.shape[section].safeParse(source[section]);
      return [section, parsed.success ? parsed.data : DEFAULT_INTELLIGENCE_CONFIG[section]];
    })
  );
  return merged as IntelligenceConfig;
}

/** Cross-field rules a single field schema cannot express. */
export function configProblem(config: IntelligenceConfig): string | null {
  if (config.schedule.endMinute <= config.schedule.startMinute) return "The production day must end after it starts.";
  if (config.schedule.breakMinutes >= config.schedule.endMinute - config.schedule.startMinute)
    return "Breaks must be shorter than the production day.";
  if (config.aging.bucketEnds.some((end, index, all) => index > 0 && end <= all[index - 1]))
    return "Stock aging periods must increase.";
  if (config.pricing.basis === "destination" && !config.pricing.destination)
    return "Choose a destination for destination prices.";
  if (config.targets.nearTargetPercent > config.targets.onTargetPercent)
    return "The near-target percentage cannot be above the on-target percentage.";
  const accounts = config.expenses.rules.map((rule) => rule.accountId);
  if (new Set(accounts).size !== accounts.length) return "Each expense account can be classified only once.";
  return null;
}
