import { db, type DbTransaction } from "../../../db";
import { reconcileClosingBalance, reconcileUnitemized } from "./closingBalanceMath";
import { readInwardsTx, type InwardsScope } from "./readInwards";
import { readHistoricalBalanceTx, readOpeningBalanceTx } from "./readOpeningBalance";

/** Calculate closing and compare to the historical source in one consistent
 * read-only snapshot. No stock adjustment or accounting mutation. */
export async function readClosingBalanceTx(tx: DbTransaction, input: InwardsScope) {
  const period = await readInwardsTx(tx, input);
  if (period.status === "unsupported") return period;
  const opening = await readOpeningBalanceTx(tx, input);
  const historical = await readHistoricalBalanceTx(tx, input, input.endDate);
  if (opening.status === "unsupported" || historical.status === "unsupported")
    throw new Error("STOCK_CLOSING_SCOPE_CHANGED");
  const closing = reconcileClosingBalance(opening.rows, period.rawMovements, historical.rows);
  const unitemized = reconcileUnitemized(
    opening.exclusions.unitemizedHistoricalValue,
    period.exclusions.unitemizedPeriodValue,
    historical.exclusions.unitemizedHistoricalValue
  );
  return {
    status: period.status,
    companyId: period.companyId,
    companyType: period.companyType,
    currency: period.currency,
    startDate: period.startDate,
    endDate: period.endDate,
    locationIds: period.locationIds,
    openingTotals: opening.totals,
    ...closing,
    unitemized,
    rawMovements: period.rawMovements,
    exclusions: { opening: opening.exclusions, period: period.exclusions, historical: historical.exclusions },
    evidenceWarnings: [
      ...new Set([
        ...opening.evidenceWarnings,
        ...period.evidenceWarnings,
        ...historical.evidenceWarnings,
        ...closing.evidenceWarnings,
        ...(unitemized.matches === false ? ["CLOSING_UNITEMIZED_VALUE_MISMATCH"] : []),
        ...(unitemized.matches === null ? ["CLOSING_UNITEMIZED_VALUE_NOT_ALLOCATABLE"] : []),
        ...(period.exclusions.otherUnallocatedLines ? ["CLOSING_OTHER_UNALLOCATED_MOVEMENTS"] : []),
      ]),
    ],
  };
}

export function readClosingBalance(input: InwardsScope) {
  return db.transaction((tx) => readClosingBalanceTx(tx, input), {
    isolationLevel: "repeatable read",
    accessMode: "read only",
  });
}
