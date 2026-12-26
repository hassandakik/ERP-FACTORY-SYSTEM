import { apiError } from "@shared/i18n/serverMessages";
import { HttpError } from "../../../lib/httpError";
import { logger } from "../../../lib/logger";

/** A balance a repair left as it was, and why. */
export type StockRepairFailure = { locationId: number; stockItemId: number; code: string; message: string };

export const isUnrecordableRate = (error: unknown): error is HttpError =>
  error instanceof HttpError && error.code === "INVENTORY_RATE_TOO_LARGE";

export function stockRepairFailure(
  { locationId, stockItemId }: { locationId: number; stockItemId: number },
  error: unknown
): StockRepairFailure {
  logger.error("[InventoryRepair] Balance not repaired", { locationId, stockItemId, error });
  return {
    locationId,
    stockItemId,
    ...apiError(isUnrecordableRate(error) ? "INVENTORY_RATE_TOO_LARGE" : "STOCK_REPAIR_ROW_FAILED"),
  };
}

/** The part of a repair's reply that says what was not repaired. */
export function stockRepairFailures(failed: StockRepairFailure[]) {
  if (failed.length === 0) return { failed };
  return { failed, failure: apiError("STOCK_REPAIR_INCOMPLETE", { count: failed.length }) };
}
