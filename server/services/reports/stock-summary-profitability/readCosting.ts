import { db, type DbTransaction } from "../../../db";
import { getInventoryCutover } from "../../accounting/perpetualInventory/cutover";
import { readInwardsTx, type InwardsScope } from "./readInwards";
import { summarizeCosting } from "./costingMath";

/** Use the same repeatable-read transaction, authorized scope and exact movement evidence. */
export async function readCostingTx(tx: DbTransaction, input: InwardsScope) {
  const period = await readInwardsTx(tx, input);
  if (period.status === "unsupported") return period;
  const cutover = await getInventoryCutover(tx, period.companyId);
  const costing = summarizeCosting(period.rawMovements, {
    companyType: period.companyType,
    effectiveFrom: cutover?.status === "ACTIVE" ? cutover.effectiveFrom : null,
    startDate: period.startDate,
    endDate: period.endDate,
  });
  return {
    status: period.status,
    companyId: period.companyId,
    currency: period.currency,
    startDate: period.startDate,
    endDate: period.endDate,
    locationIds: period.locationIds,
    ...costing,
    exclusions: period.exclusions,
    rawMovements: period.rawMovements,
    evidenceWarnings: [...new Set([...period.evidenceWarnings, ...costing.evidenceWarnings])],
  };
}

export function readCosting(input: InwardsScope) {
  return db.transaction((tx) => readCostingTx(tx, input), {
    isolationLevel: "repeatable read",
    accessMode: "read only",
  });
}
