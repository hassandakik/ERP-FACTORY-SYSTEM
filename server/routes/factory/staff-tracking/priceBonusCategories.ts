// Extracted from ./productionBonusCheckoutRoutesCalculateOffers.ts
import Decimal from "decimal.js";
import { normalizeBonusCategory } from "@shared/productionTargetBonusCategoryRates";
import { splitExtraBalesByCategory } from "@shared/productionBonusCheckoutMath";
import { usd, type BonusLine } from "../../../services/factory/staff-tracking/productionBonusCreditedCategories";
import { loadProductionBonusOfferInputs } from "../../../services/factory/staff-tracking/loadProductionBonusOfferInputs";
import { defined } from "@shared/defined";
type BonusInputs = Awaited<ReturnType<typeof loadProductionBonusOfferInputs>>;
export async function priceBonusCategories(
  extra: number,
  counts: Parameters<typeof splitExtraBalesByCategory>[1],
  rateForCategory: BonusInputs["rateForCategory"],
  approved: boolean
) {
  const portions = splitExtraBalesByCategory(extra, counts);
  const lines: BonusLine[] = [];
  let total = new Decimal(0);
  for (const part of portions) {
    // Categories with no extra bales remain visible but add no charge.
    if (part.extra === 0) {
      lines.push({ category: part.category, produced: part.count, extra: 0, rate: "0.0000", bonus: "0.00" });
      continue;
    }

    const normalized = normalizeBonusCategory(part.category);
    const rate =
      approved && !normalized ? null : await rateForCategory(defined(normalized, "normalized bonus category").key);
    if (!rate) return { issue: "Set a positive category rate for " + part.category, lines, amount: "0.00" };
    const partial = usd(rate.times(part.extra));
    // Line-level cent rounding ensures the displayed category subtotals
    // add up exactly to the worker's posted accounting amount.
    total = total.plus(new Decimal(partial));
    lines.push({
      category: part.category,
      produced: part.count,
      extra: part.extra,
      rate: rate.toFixed(4),
      bonus: partial,
    });
  }

  return { issue: null, lines, amount: usd(total) };
}
