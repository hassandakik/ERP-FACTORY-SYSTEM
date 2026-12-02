import type { DaybookEntry } from "./types";

/** Use the actual customer order reference, never a Daybook or voucher ID. */
export function daybookComparisonOrderId(entry: Pick<DaybookEntry, "txType" | "referenceTable" | "referenceId">): number | null {
  if (entry.referenceTable !== "customer_orders" || !["LOADING_CREATED", "INVOICE"].includes(entry.txType)) return null;
  const id = entry.referenceId;
  return typeof id === "number" && Number.isSafeInteger(id) && id > 0 ? id : null;
}
