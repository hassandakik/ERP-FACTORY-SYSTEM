// Extracted from ./productionBonusCategoryReviewRoutes.ts
import { z } from "zod";
import { emptyQuery, type RequestSchemas } from "../../../lib/validateRequest";
import { isBonusCategoryDate } from "@shared/productionTargetBonusCategoryRates";
import { isProductionWorkday } from "@shared/productionTargetBonusWeeklyMethod";

// parseRequest keeps its own checks and message; this fixes the shape the
// category preview panel sends.
export const decideInput = {
  query: emptyQuery,
  body: z.strictObject({
    date: z.string().optional(),
    workerId: z.number().optional(),
    decision: z.string().optional(),
    expectedAmount: z.string().optional(),
    reviewToken: z.string().optional(),
    confirm: z.boolean().optional(),
    note: z.string().optional(),
  }),
} satisfies RequestSchemas;

export function parseRequest(body: unknown): {
  date: string;
  workerId: number;
  decision: "approved" | "rejected";
  expectedAmount: string;
  reviewToken: string;
  note: string;
} | null {
  if (!body || typeof body !== "object") return null;
  const input = body as Record<string, unknown>;
  const workerId = input.workerId;
  if (
    input.confirm !== true ||
    !isBonusCategoryDate(input.date) ||
    !isProductionWorkday(input.date) ||
    typeof workerId !== "number" ||
    !Number.isSafeInteger(workerId) ||
    workerId <= 0 ||
    (input.decision !== "approved" && input.decision !== "rejected") ||
    typeof input.expectedAmount !== "string" ||
    !/^(?:0|[1-9]\d{0,11})\.\d{2}$/.test(input.expectedAmount) ||
    typeof input.reviewToken !== "string" ||
    !/^[a-f0-9]{64}$/.test(input.reviewToken) ||
    (input.note !== undefined && typeof input.note !== "string")
  )
    return null;
  const note = typeof input.note === "string" ? input.note.trim() : "";
  if (note.length > 500) return null;
  return {
    date: input.date,
    workerId,
    decision: input.decision,
    expectedAmount: input.expectedAmount,
    reviewToken: input.reviewToken,
    note,
  };
}
