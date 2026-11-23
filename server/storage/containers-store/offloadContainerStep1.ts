// Extracted from ./offload.ts
import { offloadStep } from "./offloadStep";

export async function offloadContainerStep1(
  containerId: number,
  additionalCharges: Array<{ description: string; amount: number; ledgerAccountId: number }>,
  duties: string,
  officeCharges: string,
  transferCharges: string,
  transportFees: string
) {
  const off1 = await offloadStep({
    containerId,
    additionalCharges,
    duties,
    officeCharges,
    transferCharges,
    transportFees,
  });
  const { container, totalCharges, totalBales, additionalCostPerBale, offloadItemsToStore } = off1;
  return { off1, container, totalCharges, totalBales, additionalCostPerBale, offloadItemsToStore };
}
