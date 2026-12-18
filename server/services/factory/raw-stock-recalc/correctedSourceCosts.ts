import { inArray } from "drizzle-orm";
import { db } from "../../../db";
import { MoneyDecimal, toMoney } from "../../../lib/money";
import {
  factoryContainerCommissions,
  factoryContainerOtherCharges,
  factoryContainers,
  factoryOffloadAdditionalCharges,
  factoryRawStock,
} from "@shared/schema";
import { computeCorrectContainerCost } from "./cost-math";

type SourceContainer = typeof factoryContainers.$inferSelect | null;

export function stockRemaining(container: SourceContainer, rawStock: typeof factoryRawStock.$inferSelect | undefined) {
  const containerReceivedKg = toMoney(container?.actualReceivedKg).toNumber();
  const rawStockUsedKg = rawStock ? toMoney(rawStock.usedKg).toNumber() : containerReceivedKg;
  const remainingKg = rawStock ? MoneyDecimal.max(0, toMoney(rawStock.receivedKg).minus(rawStockUsedKg)).toNumber() : 0;
  return { containerReceivedKg, remainingKg };
}

export async function loadCorrectedCosts(containerIds: number[], rows: { container: SourceContainer }[]) {
  // Load charges for corrected-cost computation
  const [allAdditionalCharges, allCommissions, allOtherCharges] = containerIds.length
    ? await Promise.all([
        db
          .select()
          .from(factoryOffloadAdditionalCharges)
          .where(inArray(factoryOffloadAdditionalCharges.containerId, containerIds)),
        db
          .select()
          .from(factoryContainerCommissions)
          .where(inArray(factoryContainerCommissions.containerId, containerIds)),
        db
          .select()
          .from(factoryContainerOtherCharges)
          .where(inArray(factoryContainerOtherCharges.containerId, containerIds)),
      ])
    : [[], [], []];

  const { chargesByContainer, commissionByContainer, otherChargesByContainer } = indexCharges(
    allAdditionalCharges,
    allCommissions,
    allOtherCharges
  );

  // Compute corrected USD cost per container
  const correctedUsdByContainer = new Map<number, { costPerKgUsd: number; fxUnresolved: boolean }>();
  const uniqueContainers = new Map();
  for (const { container } of rows) {
    if (container && !uniqueContainers.has(container.id)) uniqueContainers.set(container.id, container);
  }
  for (const [cid, container] of uniqueContainers) {
    const computed = computeCorrectContainerCost(
      container,
      chargesByContainer.get(cid) || [],
      commissionByContainer.get(cid) || null,
      otherChargesByContainer.get(cid) || []
    );
    correctedUsdByContainer.set(cid, { costPerKgUsd: computed.costPerKgUsd, fxUnresolved: computed.fxUnresolved });
  }
  return correctedUsdByContainer;
}

function indexCharges(
  allAdditionalCharges: (typeof factoryOffloadAdditionalCharges.$inferSelect)[],
  allCommissions: (typeof factoryContainerCommissions.$inferSelect)[],
  allOtherCharges: (typeof factoryContainerOtherCharges.$inferSelect)[]
) {
  const chargesByContainer = new Map();
  for (const c of allAdditionalCharges) {
    if (!chargesByContainer.get(c.containerId)?.push(c)) chargesByContainer.set(c.containerId, [c]);
  }
  const commissionByContainer = new Map();
  for (const c of allCommissions) {
    const ex = commissionByContainer.get(c.containerId);
    if (!ex || c.id > ex.id) commissionByContainer.set(c.containerId, c);
  }
  const otherChargesByContainer = new Map();
  for (const oc of allOtherCharges) {
    if (!otherChargesByContainer.get(oc.containerId)?.push(oc)) otherChargesByContainer.set(oc.containerId, [oc]);
  }
  return { chargesByContainer, commissionByContainer, otherChargesByContainer };
}
