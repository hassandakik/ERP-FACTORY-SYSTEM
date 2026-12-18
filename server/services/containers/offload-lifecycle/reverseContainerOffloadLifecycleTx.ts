import { and, desc, eq, inArray } from "drizzle-orm";

import type { DbTransaction } from "../../../db";
import * as schema from "@shared/schema";
import { toMoney } from "../../../lib/money";
import {
  postPreCutoverOffloadMovementTx,
  syncContainerStockInTx,
} from "../../accounting/perpetualInventory/stockReceipts";
import type { VoucherRetirementActor } from "../../accounting/voucher-retirement/voucherRetirement";
import { ContainerOffloadLifecycleError } from "./types";
import { reverseExistingOffload } from "./reverse";

export interface ReverseContainerOffloadLifecycleInput {
  companyId: number;
  containerId: number;
  offloadId: number;
  businessDate: string;
  actor: VoucherRetirementActor;
}

/**
 * Complete ERP offload reversal on the caller's transaction. It preserves the
 * browser route's container/offload lock order, exact stored-value reversal,
 * voucher retirement, container state transition and perpetual-ledger sync.
 */
export async function reverseContainerOffloadLifecycleTx(
  tx: DbTransaction,
  input: ReverseContainerOffloadLifecycleInput
) {
  const [container] = await tx
    .select()
    .from(schema.containers)
    .where(and(eq(schema.containers.id, input.containerId), eq(schema.containers.companyId, input.companyId)))
    .for("update")
    .limit(1);
  if (!container) throw new ContainerOffloadLifecycleError("Container not found", 404, "CONTAINER_NOT_FOUND");
  if (container.status !== "OFFLOADED") {
    throw new ContainerOffloadLifecycleError("Container is not offloaded", 409, "CONTAINER_NOT_OFFLOADED");
  }
  if (container.offloadDate !== input.businessDate) {
    throw new ContainerOffloadLifecycleError("Container offload date changed", 409, "CONTAINER_OFFLOAD_CHANGED");
  }

  const offloads = await tx
    .select()
    .from(schema.containerOffloads)
    .where(eq(schema.containerOffloads.containerId, input.containerId))
    .orderBy(desc(schema.containerOffloads.id))
    .limit(2)
    .for("update");
  if (offloads.length !== 1 || offloads[0].id !== input.offloadId || offloads[0].optional) {
    throw new ContainerOffloadLifecycleError("Offload record changed", 409, "CONTAINER_OFFLOAD_CHANGED");
  }
  const offload = offloads[0];
  const storedItems = await tx
    .select({ id: schema.containerOffloadItems.id })
    .from(schema.containerOffloadItems)
    .where(eq(schema.containerOffloadItems.offloadId, offload.id))
    .for("update");
  if (storedItems.length === 0) {
    throw new ContainerOffloadLifecycleError(
      "Exact persisted offload values are unavailable",
      409,
      "CONTAINER_OFFLOAD_VALUE_UNVERIFIED"
    );
  }

  const lineItems = await reversalLines(tx, input);
  const subLedgerDelta = await reverseExistingOffload(tx, container, offload, lineItems, {
    sourceType: "container-reverse-offload",
    actor: { userId: String(input.actor.userId), username: input.actor.username },
    retirementReason: "container-offload-recalc-reverse",
  });

  await tx
    .update(schema.containers)
    .set({ status: "OTW", offloadDate: null })
    .where(and(eq(schema.containers.id, input.containerId), eq(schema.containers.companyId, input.companyId)));
  await syncContainerStockInTx(tx, input.companyId, input.containerId);
  await postPreCutoverOffloadMovementTx(tx, {
    companyId: input.companyId,
    containerId: input.containerId,
    containerNumber: container.containerNumber,
    offloadDate: input.businessDate,
    locationId: offload.locationId,
    valueDelta: toMoney(subLedgerDelta),
    mode: "toTransit",
    reason: "Offload reversed",
    actor: { userId: String(input.actor.userId), username: input.actor.username },
  });
  return { container, offload, subLedgerDelta };
}

async function reversalLines(tx: DbTransaction, input: ReverseContainerOffloadLifecycleInput) {
  const purchaseOrders = await tx
    .select({ id: schema.purchaseOrders.id })
    .from(schema.purchaseOrders)
    .where(
      and(
        eq(schema.purchaseOrders.containerId, input.containerId),
        eq(schema.purchaseOrders.companyId, input.companyId)
      )
    )
    .for("share");
  const lineItems = purchaseOrders.length
    ? await tx
        .select({
          stockItemId: schema.poLineItems.stockItemId,
          quantity: schema.poLineItems.quantity,
          rate: schema.poLineItems.rate,
        })
        .from(schema.poLineItems)
        .where(
          inArray(
            schema.poLineItems.poId,
            purchaseOrders.map((purchaseOrder) => purchaseOrder.id)
          )
        )
    : [];
  return lineItems;
}
