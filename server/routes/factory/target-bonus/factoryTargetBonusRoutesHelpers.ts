// Extracted from ./factoryTargetBonusRoutes.ts
import { z } from "zod";
import { emptyQuery, type RequestSchemas } from "../../../lib/validateRequest";
import { targetBonusIsValidDate, type TargetBonusRow } from "../../../services/factory/target-bonus-review/targetBonusReview";

// parseDecision and the rate handler keep their own checks and messages; the
// schemas fix the shape and the JSON types the review screens send.
export const numberLike = z.union([z.number(), z.string()]);

export const decideInput = {
  query: emptyQuery,
  body: z.strictObject({
    decisions: z
      .array(
        z.strictObject({
          date: z.string(),
          workerId: numberLike,
          decision: z.string(),
          expectedAmount: numberLike,
          expectedProducedBales: numberLike.nullable().optional(),
          expectedTargetBales: numberLike.nullable().optional(),
        })
      )
      .optional(),
  }),
} satisfies RequestSchemas;

export type BonusDecision = {
  date: string;
  workerId: number;
  decision: "approved" | "rejected";
  expectedAmount: number;
  expectedProducedBales?: number;
  expectedTargetBales?: number;
};

export function parseDecision(raw: unknown): BonusDecision | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Record<string, unknown>;
  const date = value.date;
  const workerId = Number(value.workerId);
  const expectedAmount = Number(value.expectedAmount);
  const expectedProducedBales =
    value.expectedProducedBales === undefined ? undefined : Number(value.expectedProducedBales);
  const expectedTargetBales = value.expectedTargetBales === undefined ? undefined : Number(value.expectedTargetBales);
  if (
    !targetBonusIsValidDate(date) ||
    !Number.isSafeInteger(workerId) ||
    workerId <= 0 ||
    (value.decision !== "approved" && value.decision !== "rejected") ||
    !Number.isFinite(expectedAmount) ||
    expectedAmount < 0 ||
    (expectedProducedBales !== undefined &&
      (!Number.isSafeInteger(expectedProducedBales) || expectedProducedBales < 0)) ||
    (expectedTargetBales !== undefined && (!Number.isFinite(expectedTargetBales) || expectedTargetBales < 0))
  )
    return null;
  return { date, workerId, decision: value.decision, expectedAmount, expectedProducedBales, expectedTargetBales };
}

export function totals(rows: TargetBonusRow[]) {
  return {
    workers: rows.length,
    extraBales: rows.reduce((value, row) => value + row.extraBales, 0),
    pendingAmount: rows.reduce((value, row) => value + (row.status === "pending" ? row.proposedAmount : 0), 0),
    approvedAmount: rows.reduce((value, row) => value + (row.status === "approved" ? (row.lockedAmount ?? 0) : 0), 0),
    pendingCount: rows.filter((row) => row.status === "pending" && row.extraBales > 0).length,
    approvedCount: rows.filter((row) => row.status === "approved").length,
    rejectedCount: rows.filter((row) => row.status === "rejected").length,
  };
}
