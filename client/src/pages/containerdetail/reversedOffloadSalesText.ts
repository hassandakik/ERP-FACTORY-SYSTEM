/** What the reverse-offload toast says about the POS sales of the container's stock. */
import { containersText } from "@/i18n/catalog/containers";

/** The POS sales the reversal made optional, and those the books refused to change. */
export interface HeldOffloadSales {
  suspended: number;
  leftPosted: number;
}

export function heldOffloadSalesOf(reply: unknown): HeldOffloadSales {
  const held = (reply as { heldSales?: Partial<HeldOffloadSales> } | null)?.heldSales;
  return { suspended: Number(held?.suspended) || 0, leftPosted: Number(held?.leftPosted) || 0 };
}

/** The sales sentences when the reversal touched any, otherwise the plain status line. */
export function reversedOffloadDescription(held: HeldOffloadSales): string {
  const sentences: string[] = [];
  if (held.suspended > 0)
    sentences.push(containersText("containers.reversedSalesMadeOptional", { count: held.suspended }));
  if (held.leftPosted > 0)
    sentences.push(containersText("containers.reversedSalesLeftPosted", { count: held.leftPosted }));
  return sentences.length > 0 ? sentences.join(" ") : containersText("containers.containerStatus");
}
