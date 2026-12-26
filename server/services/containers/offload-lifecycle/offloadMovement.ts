import type Decimal from "decimal.js";
import type { StockMovementRequest } from "../../inventory/stockMovementIntegrityService";

/**
 * How an offload line is written to the stock movement record. A line whose
 * order quantity nets below zero moves the other way, and the record only
 * takes positive quantities, so the location changes side instead.
 */
export function offloadMovement(
  direction: "received" | "taken back",
  quantity: Decimal,
  locationId: number
): Pick<StockMovementRequest, "kind" | "quantity" | "fromLocationId" | "toLocationId"> {
  const incoming = (direction === "received") !== quantity.isNegative();
  return {
    kind: direction === "received" && incoming ? "receipt" : "adjustment",
    quantity: quantity.abs().toFixed(3),
    ...(incoming ? { toLocationId: locationId } : { fromLocationId: locationId }),
  };
}
