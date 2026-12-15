import { and, eq } from "drizzle-orm";
import { containers, containerOffloads } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { assertPropertiesLocalReceivingTx } from "./assertPropertiesLocalReceivingTx";
import { ContainerOffloadLifecycleError } from "./types";
import { verifiedLocalOffloadChargeVoucherIdsTx } from "./verifiedLocalOffloadChargeVoucherIdsTx";

// Guards and writes used by POST /api/containers/:id/reverse-offload.

/** 409 raised when the container or its offload changed while the reversal waited for its locks. */
export function offloadChangedError(
  message: string,
  code = "CONTAINER_OFFLOAD_CHANGED"
): ContainerOffloadLifecycleError {
  return new ContainerOffloadLifecycleError(message, 409, code);
}

/** Verified local offload charge vouchers, only for a container enrolled in Properties local receiving. */
export async function verifiedChargeIdsWhenEnrolled(
  tx: DbTransaction,
  enrolled: boolean,
  target: { companyId: number; containerId: number; containerNumber: string }
): Promise<number[] | null> {
  return enrolled
    ? await verifiedLocalOffloadChargeVoucherIdsTx(tx, target.companyId, target.containerId, target.containerNumber)
    : null;
}

/**
 * Reverses an OFFLOADED container that has no offload record back to OTW.
 * Locks the container, then confirms no offload record appeared meanwhile; a
 * Properties-enrolled container is held for reconciliation instead.
 */
export async function reverseUnrecordedOffloadTx(
  tx: DbTransaction,
  companyId: number,
  containerId: number
): Promise<void> {
  const [locked] = await tx
    .select()
    .from(containers)
    .where(and(eq(containers.id, containerId), eq(containers.companyId, companyId)))
    .for("update");
  if (!locked || locked.status !== "OFFLOADED") throw offloadChangedError("Container changed during reverse");
  const [freshOffload] = await tx
    .select({ id: containerOffloads.id })
    .from(containerOffloads)
    .where(eq(containerOffloads.containerId, containerId))
    .for("update");
  if (freshOffload) throw offloadChangedError("Offload record changed during reverse");
  const policy = await assertPropertiesLocalReceivingTx(tx, companyId, containerId);
  if (policy.enrolled)
    throw offloadChangedError(
      "Verified Factory offload evidence is missing; reconcile before reversal",
      "PROPERTIES_RECEIPT_HELD"
    );
  await tx.update(containers).set({ status: "OTW", offloadDate: null }).where(eq(containers.id, containerId));
}
