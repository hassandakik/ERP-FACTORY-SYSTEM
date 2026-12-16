import { toMoney } from "../../../lib/money";
import type { currencyTotals } from "./statementHandoverPlan";

/** The original's per-currency totals plus the USD opening line, when one is carried. */
export function withOpeningLine(perCurrency: ReturnType<typeof currencyTotals>, masterOpening: string | null) {
  const expected = { ...perCurrency };
  if (masterOpening !== null) {
    const usd = expected.USD ?? { native: "0.00", base: "0.00", lines: 0 };
    const add = toMoney(masterOpening);
    expected.USD = {
      native: toMoney(usd.native).plus(add).toFixed(2),
      base: toMoney(usd.base).plus(add).toFixed(2),
      lines: usd.lines + 1,
    };
  }
  return expected;
}
