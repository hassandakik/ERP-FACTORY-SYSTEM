import { isBonusCategoryDate } from "@shared/productionTargetBonusCategoryRates";
import { mondayOfProductionBonusWeek } from "@shared/productionTargetBonusWeeklyMethod";

export interface WeeklyDecision {
  weekStart: string;
  workerId: number;
  decision: "approved" | "rejected";
  expectedAmount: string;
  reviewToken: string;
  note: string;
}
function hasReviewTarget(
  v: Record<string, unknown>
): v is Record<string, unknown> & Pick<WeeklyDecision, "weekStart" | "workerId" | "decision"> {
  return (
    v.confirm === true &&
    isBonusCategoryDate(v.weekStart) &&
    mondayOfProductionBonusWeek(v.weekStart) === v.weekStart &&
    typeof v.workerId === "number" &&
    Number.isSafeInteger(v.workerId) &&
    v.workerId > 0 &&
    (v.decision === "approved" || v.decision === "rejected")
  );
}

function validReviewAmount(amount: unknown): amount is string {
  return typeof amount === "string" && /^(?:0|[1-9]\d{0,5})\.\d{2}$/.test(amount) && Number(amount) > 0;
}

function isReviewToken(token: unknown): token is string {
  return typeof token === "string" && /^[a-f0-9]{64}$/.test(token);
}

export function parseDecision(body: unknown): WeeklyDecision | null {
  if (!body || typeof body !== "object") return null;
  const v = body as Record<string, unknown>;
  if (
    !hasReviewTarget(v) ||
    !validReviewAmount(v.expectedAmount) ||
    !isReviewToken(v.reviewToken) ||
    (v.note !== undefined && typeof v.note !== "string")
  )
    return null;
  const note = typeof v.note === "string" ? v.note.trim() : "";
  if (note.length > 500) return null;
  return {
    weekStart: v.weekStart,
    workerId: v.workerId,
    decision: v.decision,
    expectedAmount: v.expectedAmount,
    reviewToken: v.reviewToken,
    note,
  };
}
