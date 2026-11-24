// Extracted from ./offload.ts
import { planContainerOffloadCosts } from "./planContainerOffloadCosts";

export async function prepareContainerOffload(
  containerId: number,
  additionalCharges: Array<{ description: string; amount: number; ledgerAccountId: number }>,
  duties: string,
  officeCharges: string,
  transferCharges: string,
  transportFees: string
) {
  const off1 = await planContainerOffloadCosts({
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
