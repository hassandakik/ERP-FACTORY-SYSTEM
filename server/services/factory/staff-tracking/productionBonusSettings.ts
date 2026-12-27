import Decimal from "decimal.js";
import { z } from "zod";
import { emptyQuery, type RequestSchemas } from "../../../lib/validateRequest";

/** READ-ONLY previews and append-only settings. No bonuses are posted here. */
// The settings handler keeps its own checks and message; this fixes the shape.
const settingsNumber = z.union([z.number(), z.string()]);
export const saveSettingsInput = {
  query: emptyQuery,
  body: z.strictObject({
    scope: z.string().nullable().optional(),
    workerId: settingsNumber.nullable().optional(),
    effectiveFrom: z.string().optional(),
    enabled: z.boolean().optional(),
    ratePerExtraBale: settingsNumber.optional(),
    note: z.string().nullable().optional(),
    requestKey: settingsNumber.nullable().optional(),
  }),
} satisfies RequestSchemas;
export function parseRate(input: unknown): string | null {
  if (typeof input !== "number" && typeof input !== "string") return null;
  if (!/^\d{1,5}(\.\d{1,4})?$/.test(String(input))) return null;
  const value = new Decimal(String(input));
  return value.greaterThan(10000) ? null : value.toFixed(4);
}
export type SnapshotRow = {
  date: string;
  workerId: number | string;
  workerName: string;
  employeeCode: string | null;
  category: string | null;
  status: string;
  targetBales: string | null;
  producedBales: string | null;
};
export type LinkRow = { id: number | string; fromDate: string; toDate: string | null; workerIds: number[] | string };

export function hasInvalidBonusScope(scope: string, effectiveFrom: string | null) {
  return !["company", "worker"].includes(scope) || !effectiveFrom;
}

export function hasInvalidWorkerId(scope: string, workerId: number | null) {
  return scope === "worker" && (!Number.isSafeInteger(workerId) || (workerId ?? 0) <= 0);
}

export function matchesPreviousRule(previous: Record<string, unknown>, scope: string, workerId: number | null) {
  return previous.scope === scope && Number(previous.workerId ?? 0) === (workerId ?? 0);
}
