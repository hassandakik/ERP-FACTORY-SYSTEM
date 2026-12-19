// Extracted from ../../../routes/factory/staff-tracking/productionBonusCheckoutRoutesCalculateOffers.ts
import { priceBonusCategories } from "../../../routes/factory/staff-tracking/priceBonusCategories";
import { standardBonus, reviewedBonus } from "../../../routes/factory/staff-tracking/reviewedBonus";
import type { DatabaseOrTransaction } from "../../../db";
import {
  creditedCategories,
  type BonusLine,
  type Method,
} from "../../../routes/factory/staff-tracking/productionBonusCheckoutRoutesCreditedCategories";
import { loadProductionBonusOfferInputs } from "../../../routes/factory/staff-tracking/loadProductionBonusOfferInputs";
type BonusInputs = Awaited<ReturnType<typeof loadProductionBonusOfferInputs>>;
type Day = BonusInputs["daily"][number] & { extraBales: number };
type Claim = NonNullable<ReturnType<BonusInputs["claimsByDay"]["get"]>>;

export async function quoteDailyBonus(
  tx: DatabaseOrTransaction,
  companyId: number,
  method: Method,
  item: Day,
  input: {
    claim: Claim | undefined;
    weeklyFlat: boolean;
    weeklyClaim: boolean;
    priorCategory: boolean;
    rateForWorker: BonusInputs["rateForWorker"];
    rateForCategory: BonusInputs["rateForCategory"];
  }
) {
  const { claim, weeklyFlat, weeklyClaim, priorCategory, rateForWorker, rateForCategory } = input;

  if (claim)
    return { ...(await reviewedBonus(claim, item, method, rateForWorker, rateForCategory)), handledByWeekly: false };
  if (weeklyFlat || weeklyClaim)
    return blocked(
      weeklyClaim
        ? "Already covered by a weekly bonus review"
        : "This week uses the weekly flat bonus; pay through Weekly Bonus Payroll",
      true
    );
  if (priorCategory) return blocked("An older category-bonus review already exists; reconcile before paying");
  const issue = eligibilityIssue(item);
  if (issue) return blocked(issue);
  if (method === "standard") return { ...standardBonus(item, rateForWorker), handledByWeekly: false };
  return categoryBonus(tx, companyId, item, rateForCategory);
}
function blocked(issue: string, handledByWeekly = false) {
  return { lines: [] as BonusLine[], amount: "0.00", issue, handledByWeekly };
}
function eligibilityIssue(item: Day) {
  if (!item.targetConfigured || item.targetBales <= 0 || !Number.isFinite(item.targetBales))
    return item.producedBales > 0 ? "Save a positive Production Targets target first" : "Weekly target not exceeded";
  return item.extraBales <= 0 ? "Weekly target not exceeded" : null;
}
async function categoryBonus(
  tx: DatabaseOrTransaction,
  companyId: number,
  item: Day,
  rateForCategory: BonusInputs["rateForCategory"]
) {
  if (!Number.isSafeInteger(item.extraBales))
    return blocked("Category bonus needs a whole number of extra bales; verify the daily target");
  const counts = await creditedCategories(tx, companyId, item.date, item.workerId, item.linkGroupId);
  const credited = counts.reduce((sum, c) => sum + c.count, 0);
  if (credited !== item.producedBales || credited === 0)
    return blocked("Bale category evidence does not match worker production; reconcile stock entry");
  return { ...(await priceBonusCategories(item.extraBales, counts, rateForCategory, false)), handledByWeekly: false };
}
