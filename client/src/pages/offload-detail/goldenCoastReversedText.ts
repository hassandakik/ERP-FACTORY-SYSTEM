import { offloadDetailText } from "@/i18n/catalog/offload-detail";
import { heldOffloadSalesOf } from "@/pages/containerdetail/reversedOffloadSalesText";

/** What reversing the offload did to the POS sales of the container's stock, otherwise the plain status line. */
export function reversedDescription(reply: unknown): string {
  const held = heldOffloadSalesOf(reply);
  const sentences: string[] = [];
  if (held.suspended > 0)
    sentences.push(offloadDetailText("offload-detail.reversedSalesMadeOptional", { count: held.suspended }));
  if (held.leftPosted > 0)
    sentences.push(offloadDetailText("offload-detail.reversedSalesLeftPosted", { count: held.leftPosted }));
  return sentences.join(" ") || offloadDetailText("offload-detail.offloadContainer");
}
