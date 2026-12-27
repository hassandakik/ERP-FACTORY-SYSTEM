// Extracted from ./productionBonusCheckoutRoutesCalculateOffers.ts
import Decimal from "decimal.js";
import { rateChangeMayRepriceReview } from "@shared/productionBonusUnpaidRatePolicy";
import {
  usd,
  type BonusLine,
  type Method,
} from "../../../services/factory/staff-tracking/productionBonusCreditedCategories";
import { loadProductionBonusOfferInputs } from "../../../services/factory/staff-tracking/loadProductionBonusOfferInputs";
import { priceBonusCategories } from "./priceBonusCategories";
type BonusInputs = Awaited<ReturnType<typeof loadProductionBonusOfferInputs>>;
type Day = BonusInputs["daily"][number] & { extraBales: number };
type Claim = NonNullable<ReturnType<BonusInputs["claimsByDay"]["get"]>>;
export async function reviewedBonus(
  claim: Claim,
  item: Day,
  method: Method,
  rateForWorker: BonusInputs["rateForWorker"],
  rateForCategory: BonusInputs["rateForCategory"]
) {
  const { amount, lines, issue } = savedReview(claim, method);
  if (!rateChangeMayRepriceReview(claim.status, claim.paymentStatus)) {
    // Once a payment claim exists, neither reversal nor later edits can
    // rewrite its originally reviewed amount and category breakdown.
    if (method === "standard" && lines.length === 0 && item.extraBales > 0)
      lines.push({
        category: "All categories",
        produced: item.producedBales,
        extra: item.extraBales,
        rate: reviewedRate(claim, item),
        bonus: amount,
      });

    return { amount, lines, issue };
  }

  if (method === "standard") lines.length = 0;
  if (item.extraBales <= 0) return { amount: "0.00", lines: [], issue: "Weekly target not exceeded" };
  if (issue) return { amount, lines, issue };
  if (method === "standard") return standardBonus(item, rateForWorker, amount);
  return approvedCategories(lines, item, rateForCategory, amount);
}
function savedReview(claim: Claim, method: Method) {
  const lines: BonusLine[] = [];
  let issue: string | null = null;

  if (claim.checkoutMethod && claim.checkoutMethod !== method) issue = "Already reviewed using another bonus method";
  if (!claim.checkoutMethod && method === "category") issue = "Already reviewed with standard per-bale bonus";
  const savedLines = claim.breakdown;
  if (Array.isArray(savedLines))
    for (const line of savedLines) {
      if (line && typeof line === "object") lines.push(line as BonusLine);
    }
  const amount = usd(String(claim.amount));

  return { amount, lines, issue };
}
export function standardBonus(item: Day, rateForWorker: BonusInputs["rateForWorker"], amount = "0.00") {
  const lines: BonusLine[] = [];
  let issue: string | null = null;
  const rate = rateForWorker(item.workerId);
  if (!rate) issue = "Set the worker/company per-bale rate first";
  else {
    amount = usd(rate.times(item.extraBales));
    lines.splice(0, lines.length, {
      category: "All categories",
      produced: item.producedBales,
      extra: item.extraBales,
      rate: rate.toFixed(4),
      bonus: amount,
    });
  }

  return { amount, lines, issue };
}

async function approvedCategories(
  lines: BonusLine[],
  item: Day,
  rateForCategory: BonusInputs["rateForCategory"],
  amount: string
) {
  let issue: string | null;
  if (!lines.length) issue = "Missing approved category breakdown; reconcile before paying";
  else if (!Number.isSafeInteger(item.extraBales)) issue = "Category bonus needs a whole number of weekly extra bales";
  else {
    // Previously approved but unpaid category records are repriced using
    // this week's NET surplus, never the obsolete individual-day extras.
    const counts = lines.map((line) => ({ category: line.category, count: line.produced }));
    if (
      counts.some((row) => !Number.isSafeInteger(row.count) || row.count < 0) ||
      counts.reduce((sum, row) => sum + row.count, 0) !== item.producedBales
    )
      issue = "Invalid approved category breakdown; reconcile stock entry";
    else {
      const priced = await priceBonusCategories(item.extraBales, counts, rateForCategory, true);
      if (!priced.issue) return priced;
      issue = priced.issue;
    }
  }
  return { amount, lines, issue };
}
function reviewedRate(claim: Claim, item: Day) {
  return new Decimal(String(claim.ratePerBale ?? item.ratePerBale ?? 0)).toFixed(4);
}
