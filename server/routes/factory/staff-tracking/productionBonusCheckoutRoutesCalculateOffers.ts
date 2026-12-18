import { quoteDailyBonus } from "../../../services/factory/staff-tracking/quoteDailyBonus";
type BonusInputs = Awaited<ReturnType<typeof loadProductionBonusOfferInputs>>;
type Day = BonusInputs["daily"][number] & { extraBales: number };
type Claim = NonNullable<ReturnType<BonusInputs["claimsByDay"]["get"]>>;
// Extracted from ./productionBonusCheckoutRoutes.ts to keep that module under the source-size cap.
import type { DatabaseOrTransaction } from "../../../db";
import { mondayOfProductionBonusWeek } from "@shared/productionTargetBonusWeeklyMethod";
import { hash, type Method, type Offer } from "./productionBonusCheckoutRoutesCreditedCategories";
import { loadProductionBonusOfferInputs } from "./loadProductionBonusOfferInputs";
import { defined } from "@shared/defined";

export async function calculateOffers(
  tx: DatabaseOrTransaction,
  companyId: number,
  from: string,
  to: string,
  method: Method,
  rosterDate: string = to
): Promise<Offer[]> {
  const {
    rosterWorkerIds,
    daily,
    claimsByDay,
    weeklyMethods,
    weeklyReviews,
    categoryClaims,
    weeklyExtras,
    weeklyDisplays,
    shownWeekly,
    rateForWorker,
    rateForCategory,
  } = await loadProductionBonusOfferInputs(tx, companyId, from, to, rosterDate);
  const result: Offer[] = [];
  for (const source of daily) {
    if (source.date < from || source.date > to || !rosterWorkerIds.has(source.workerId)) continue;
    const date = source.date;
    const key = date + ":" + source.workerId;
    const claim = claimsByDay.get(key);
    const item = { ...source, extraBales: offerExtraBales(source, claim, weeklyExtras, key) };
    const weekStart = defined(mondayOfProductionBonusWeek(date), "production bonus week start");
    const weeklyFlat =
      weeklyMethods.find((row) => String(row.week).slice(0, 10) <= weekStart)?.method === "weekly_flat";
    const weeklyClaim = weeklyReviews.some(
      (row) =>
        Number(row.id) === item.workerId &&
        String(row.start).slice(0, 10) <= date &&
        String(row.end).slice(0, 10) >= date
    );
    const { lines, amount, issue, handledByWeekly } = await quoteDailyBonus(tx, companyId, method, item, {
      claim,
      weeklyFlat,
      weeklyClaim,
      priorCategory: categoryClaims.has(key),
      rateForWorker,
      rateForCategory,
    });
    const status = bonusOfferStatus(claim, item, handledByWeekly, issue, amount);
    const offerCore = {
      date,
      workerId: item.workerId,
      workerName: item.workerName,
      target: item.targetBales,
      produced: item.producedBales,
      extra: item.extraBales,
      method,
      lines,
      amount,
    };
    // The sheet renders the fee once per worker/week, without adding it to any daily checkout.
    const weekKey = weekStart + ":" + item.workerId;
    const weeklyBonus =
      (weeklyFlat || weeklyClaim) && !shownWeekly.has(weekKey) ? weeklyDisplays.get(weekKey) : undefined;
    if (weeklyBonus) shownWeekly.add(weekKey);
    result.push({
      ...offerCore,
      linkGroupId: item.linkGroupId,
      category: item.category,
      weeklyBonus,
      token:
        claim?.paymentStatus && typeof claim.calculationHash === "string" ? claim.calculationHash : hash(offerCore),
      status,
      issue,
    });
  }
  return result;
}

function bonusOfferStatus(
  claim: Claim | undefined,
  item: Day,
  handledByWeekly: boolean,
  issue: string | null,
  amount: string
) {
  if (claim?.paymentStatus === "POSTED") return "paid" as const;
  if (claim?.paymentStatus === "REVERSED") return "reversed" as const;
  if (claim?.status === "rejected") return "rejected" as const;
  if (handledByWeekly) return "weekly" as const;
  if (issue === "Weekly target not exceeded" || (item.targetBales <= 0 && item.producedBales === 0 && !claim))
    return "no_bonus" as const;
  return pendingStatus(issue, claim, item, amount);
}
function pendingStatus(issue: string | null, claim: Claim | undefined, item: Day, amount: string): Offer["status"] {
  if (
    issue &&
    ["Save a positive", "Set the worker", "Set a positive category"].some((prefix) => issue.startsWith(prefix))
  )
    return "needs_setup";
  if (issue) return "blocked";
  if (claim) return "approved";
  return item.extraBales > 0 && Number(amount) > 0 ? "pending" : "no_bonus";
}

function offerExtraBales(
  source: BonusInputs["daily"][number],
  claim: Claim | undefined,
  weeklyExtras: BonusInputs["weeklyExtras"],
  key: string
) {
  if (claim?.paymentStatus === "POSTED" || claim?.paymentStatus === "REVERSED") {
    return Number(claim.extraBales ?? source.extraBales);
  }
  return weeklyExtras.get(key) ?? 0;
}
