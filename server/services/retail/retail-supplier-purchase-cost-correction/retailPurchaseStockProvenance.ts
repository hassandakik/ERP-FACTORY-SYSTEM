import Decimal from "decimal.js";
import { retailStockMovements, retailVariantInventory } from "@shared/schema";
import { check, money } from "./retailPurchaseCorrectionGuards";

type Movement = typeof retailStockMovements.$inferSelect;
type Stock = typeof retailVariantInventory.$inferSelect;

/** Prove that one receipt still owns every unit, even after internal transfers. */
export function verifyRetailPurchaseStockProvenance(
  movements: Movement[],
  stocks: Stock[],
  verifiedSaleMovements: ReadonlySet<number> = new Set()
) {
  const receipts = movements.filter(
    (row) => row.referenceType === "supplier_purchase" && row.movementType === "receive"
  );
  check(receipts.length === 1, "the item must come from exactly one supplier receipt");
  const receipt = receipts[0];
  check(
    money(receipt.quantityBefore).isZero() && money(receipt.quantityDelta).gt(0),
    "receipt was not an initial stock intake"
  );
  const quantityByLocation = new Map<number, Decimal>();
  const transfers = new Map<string, Movement[]>();
  for (const row of movements) {
    if (row.id !== receipt.id && !verifiedSaleMovements.has(row.id)) {
      check(
        row.referenceType === "retail_transfer" &&
          ["transfer_in", "transfer_out"].includes(row.movementType) &&
          !!row.referenceId,
        "sold, returned, received again or adjusted items need a dedicated correction"
      );
      const isDispatchMovement = () =>
        row.metadata.phase === "dispatch" || row.metadata.phase === "receive" ? 0 : Number(row.metadata.revision ?? 0);
      const revision = isDispatchMovement();
      check(Number.isSafeInteger(revision) && revision >= 0, "invalid transfer correction revision");
      const key = row.referenceId + ":" + revision;
      const group = transfers.get(key) ?? [];
      group.push(row);
      transfers.set(key, group);
    }
    const before = quantityByLocation.get(row.locationId) ?? money(0);
    const after = before.plus(money(row.quantityDelta));
    check(
      before.eq(row.quantityBefore) && after.eq(row.quantityAfter) && after.gte(0),
      "stock movement chain does not reconcile"
    );
    quantityByLocation.set(row.locationId, after);
  }
  for (const rows of transfers.values()) {
    check(
      rows.length === 2 &&
        rows[0].locationId !== rows[1].locationId &&
        rows[0].movementType !== rows[1].movementType &&
        money(rows[0].quantityDelta).plus(rows[1].quantityDelta).isZero(),
      "transfer is not a complete internal pair"
    );
  }
  const actual = new Map(stocks.map((row) => [row.locationId, money(row.quantity)]));
  for (const location of new Set([...actual.keys(), ...quantityByLocation.keys()])) {
    check(
      (actual.get(location) ?? money(0)).eq(quantityByLocation.get(location) ?? money(0)),
      "current inventory differs from receipt/transfer history"
    );
  }
  const quantity = stocks.reduce((sum, row) => sum.plus(money(row.quantity)), money(0));
  check(quantity.eq(receipt.quantityDelta), "the complete original quantity is no longer available");
  return { receipt, quantity };
}
