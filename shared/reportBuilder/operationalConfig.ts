import { z } from "zod";
import type { ReportSourceColumn } from "./dataSources";

const key = z.string().regex(/^[A-Za-z][A-Za-z0-9_.-]{0,79}$/);
const companyId = z.number().int().min(1).max(2147483647);
const name = z.string().trim().min(1).max(200);
const days = z.number().int().min(0).max(365);
const common = {
  additionalBindingKeys: z.array(key).max(8).default([]),
  deadlineOverrides: z
    .array(z.object({ transporter: name, days }).strict())
    .max(50)
    .default([]),
  defaultDeadlineDays: days.default(14),
  sortBy: z
    .enum(["source-order", "eta", "borderDate", "offloadDate", "containerNumber", "companyName", "agent", "status"])
    .default("source-order"),
};
export const operationalConfigSchema = z.discriminatedUnion("mode", [
  z
    .object({ mode: z.literal("logistics"), ...common, scope: z.enum(["all", "active", "completed"]).default("all") })
    .strict(),
  z
    .object({
      mode: z.literal("duties"),
      ...common,
      balanceBindingKey: key,
      agents: z
        .array(
          z
            .object({
              companyId,
              agent: name,
              accountId: companyId,
              sign: z.enum(["debit-positive", "credit-positive"]),
            })
            .strict()
        )
        .min(1)
        .max(20),
      coverageConfirmed: z.literal(true),
    })
    .strict(),
]);
export type OperationalConfig = z.output<typeof operationalConfigSchema>;
export const LOGISTICS_SOURCE_IDS = ["erp-logistics", "sp-logistics"] as const;
export const isLogisticsSource = (source: string) => (LOGISTICS_SOURCE_IDS as readonly string[]).includes(source);
export const operationalBindingKeys = (config: OperationalConfig) => [
  ...config.additionalBindingKeys,
  ...(config.mode === "duties" ? [config.balanceBindingKey] : []),
];

const column = (key: string, type: ReportSourceColumn["type"], nullable = false): ReportSourceColumn => ({
  key,
  type,
  nullable,
});
export const LOGISTICS_DERIVED_COLUMNS = [
  column("stage", "text"),
  column("maxOffloadDate", "date", true),
  column("daysDelayed", "integer", true),
  column("isOverdue", "boolean"),
  column("docsReadyNotSent", "boolean"),
  column("etaYear", "integer", true),
  column("etaMonth", "integer", true),
  column("etaInReportingYear", "boolean"),
  column("reportingDate", "date"),
];
export const DUTY_DERIVED_COLUMNS = [
  column("allocationStatus", "text"),
  column("estimatedClearedUsd", "decimal", true),
  column("estimatedRemainingUsd", "decimal", true),
  column("allocationBasis", "text"),
];
export const operationalColumns = (config: OperationalConfig) => [
  ...LOGISTICS_DERIVED_COLUMNS,
  ...(config.mode === "duties" ? DUTY_DERIVED_COLUMNS : []),
];
