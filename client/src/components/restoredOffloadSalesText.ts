import { offloadText } from "@/i18n/catalog/offload";

/** What offloading a container again did to the POS sales its reversal had made optional; empty when it held none. */
export function restoredSalesText(reply: unknown): string {
  const restored = (reply as { restoredSales?: { restored?: number; stillOptional?: number } } | null)?.restoredSales;
  const sentences: string[] = [];
  if (Number(restored?.restored) > 0)
    sentences.push(offloadText("offload.heldSalesPostedAgain", { count: Number(restored?.restored) }));
  if (Number(restored?.stillOptional) > 0)
    sentences.push(offloadText("offload.heldSalesStillOptional", { count: Number(restored?.stillOptional) }));
  return sentences.join(" ");
}
