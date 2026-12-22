import { getErrorMessage } from "../../../lib/httpHandlers";
import { db } from "../../../db";
import { containers, containerCharges, purchaseOrders } from "@shared/schema";
import { eq, and, inArray } from "drizzle-orm";
import { differsByMoreThanTolerance as differs } from "../../../routes/containers/containerHelpers";
import { moneyString, toMoney } from "../../../lib/money";
import { readContainerTotals } from "./readContainerTotals";

import { containerTotals, summedContainerCharges } from "../../../routes/containers/accounting/costingHelpers";
export async function syncContainerTotals(
  allPos: (typeof purchaseOrders.$inferSelect)[],
  companyIdsToProcess: number[],
  errors: string[]
) {
  let updatedContainerCharges = 0;
  // ── Update container totals ──────────────────────────────────────────
  let updatedContainers = 0;
  const containerIds = [...new Set(allPos.map((p) => p.containerId))];
  for (const cid of containerIds) {
    try {
      const { chargeSums, containerItemsTotal, containerChargesTotal, containerGrandTotal } = containerTotals(
        allPos,
        cid
      );

      const existingContainer = await readContainerTotals(cid, companyIdsToProcess);

      if (
        existingContainer &&
        (await updateContainerTotals(cid, companyIdsToProcess, existingContainer, {
          containerItemsTotal,
          containerChargesTotal,
          containerGrandTotal,
        }))
      )
        updatedContainers++;

      // ── Repair container_charges rows ────────────────────────────────
      // Aggregate each charge type across all POs for this container
      if (!cid || !existingContainer) continue;
      {
        const summedCharges = summedContainerCharges(chargeSums);
        for (const { chargeType, amount } of summedCharges) {
          if (await syncCharge(cid, chargeType, amount)) updatedContainerCharges++;
        }
      }
    } catch (cErr: unknown) {
      errors.push(`Container ${cid}: ${getErrorMessage(cErr)}`);
    }
  }

  const scannedContainers = containerIds.length;

  return { updatedContainers, updatedContainerCharges, scannedContainers };
}
async function syncCharge(
  cid: number,
  chargeType: string,
  amount: ReturnType<typeof summedContainerCharges>[number]["amount"]
) {
  const [existingCharge] = await db
    .select({ id: containerCharges.id, amount: containerCharges.amount })
    .from(containerCharges)
    .where(and(eq(containerCharges.containerId, cid), eq(containerCharges.chargeType, chargeType)))
    .limit(1);
  if (amount.isZero()) {
    if (existingCharge) {
      await db.delete(containerCharges).where(eq(containerCharges.id, existingCharge.id));
      return true;
    }
  } else {
    if (differs(toMoney(existingCharge?.amount), amount)) {
      if (existingCharge) {
        await db
          .update(containerCharges)
          .set({ amount: moneyString(amount) })
          .where(eq(containerCharges.id, existingCharge.id));
      } else {
        await db.insert(containerCharges).values({ containerId: cid, chargeType, amount: moneyString(amount) });
      }
      return true;
    }
  }
  return false;
}

async function updateContainerTotals(
  cid: number,
  companyIdsToProcess: number[],
  existingContainer: NonNullable<Awaited<ReturnType<typeof readContainerTotals>>>,
  {
    containerItemsTotal,
    containerChargesTotal,
    containerGrandTotal,
  }: Pick<ReturnType<typeof containerTotals>, "containerItemsTotal" | "containerChargesTotal" | "containerGrandTotal">
) {
  const mismatch =
    differs(toMoney(existingContainer.itemsTotal), containerItemsTotal) ||
    differs(toMoney(existingContainer.chargesTotal), containerChargesTotal) ||
    differs(toMoney(existingContainer.grandTotal), containerGrandTotal);
  if (mismatch) {
    await db
      .update(containers)
      .set({
        itemsTotal: moneyString(containerItemsTotal),
        chargesTotal: moneyString(containerChargesTotal),
        grandTotal: moneyString(containerGrandTotal),
      })
      .where(and(eq(containers.id, cid), inArray(containers.companyId, companyIdsToProcess)));
    return true;
  }
  return false;
}
