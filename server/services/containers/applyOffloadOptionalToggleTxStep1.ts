// Extracted from ./offloadOptionalToggle.ts
import { and, eq, sql } from "drizzle-orm";
import { containerOffloadItems, containerOffloads, containers } from "@shared/schema";
import type { db } from "../../db";
import { resultRows } from "../../lib/queryResult";

/** The transaction handle drizzle passes to a `db.transaction` callback. */
export type OffloadOptionalToggleTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export class OffloadOptionalToggleError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status: number, code: string) {
    super(message);
    this.name = "OffloadOptionalToggleError";
    this.status = status;
    this.code = code;
  }
}

export interface OffloadOptionalToggleInput {
  companyId: number;
  offloadId: number;
  /**
   * The state the caller asked for. The UI button is explicit — Suspend or
   * Restore — so a caller that states its intent makes a retransmission
   * recognizable: a request whose target is already the current state is a
   * replay, not a second toggle in the opposite direction. Omitted by legacy
   * callers, which keep the pure "flip what I saw" toggle semantics.
   */
  requestedOptional?: boolean | null;
  /** Stable caller identity when one was supplied; otherwise a per-request id. */
  requestId?: string | null;
  actorUserId?: string | null;
  actorUsername?: string | null;
}

export interface OffloadOptionalToggleOutcome {
  optional: boolean;
  /** True when the locked state already matched the requested target. */
  replayed: boolean;
  message: string;
}

export function suspendMessage(): string {
  return "Offload suspended — stock removed, vouchers set to optional, container moved back to OTW.";
}

export function restoreMessage(): string {
  return "Offload restored — stock re-added, vouchers made active, container marked OFFLOADED.";
}

export async function applyOffloadOptionalToggleTxStep1(
  input: OffloadOptionalToggleInput,
  tx: OffloadOptionalToggleTransaction
) {
  const { companyId, offloadId } = input;

  // The state the caller is reacting to. Read before the row lock so a request
  // without an explicit target keeps the meaning the UI showed.
  const [requested] = await tx
    .select({
      containerId: containerOffloads.containerId,
      optional: containerOffloads.optional,
      companyId: containers.companyId,
    })
    .from(containerOffloads)
    .innerJoin(containers, eq(containerOffloads.containerId, containers.id))
    .where(eq(containerOffloads.id, offloadId))
    .limit(1);

  if (!requested) {
    throw new OffloadOptionalToggleError("Offload not found", 404, "OFFLOAD_NOT_FOUND");
  }
  if (requested.companyId !== companyId) {
    throw new OffloadOptionalToggleError("No access to this company", 403, "COMPANY_ACCESS_DENIED");
  }

  const targetOptional = input.requestedOptional == null ? !requested.optional : Boolean(input.requestedOptional);

  if (requested.optional === targetOptional) {
    // The caller asked for the state the offload is already in. That is a
    // retransmission of work which committed, so it is reported rather than
    // executed again — no lock, no stock movement, no voucher flip.
    return {
      done: true as const,
      value: {
        optional: targetOptional,
        replayed: true,
        message: targetOptional ? suspendMessage() : restoreMessage(),
      } satisfies Awaited<Promise<OffloadOptionalToggleOutcome>>,
    };
  }

  // Ownership gate for the requests that do have work to do. Without it two
  // overlapping toggles both read the pre-transition state and both apply it,
  // which is how one suspend removed the offloaded stock twice. Rejecting the
  // overlapping request is the same decision the Supplier Partner offload guard
  // makes with SP_OFFLOAD_IN_PROGRESS.
  const lockRows = resultRows<{ locked: boolean }>(
    await tx.execute(
      sql`SELECT pg_try_advisory_xact_lock(hashtext(${`offload-optional-toggle:${companyId}:${offloadId}`})) AS locked`
    )
  );
  if (!lockRows[0]?.locked) {
    throw new OffloadOptionalToggleError(
      "This offload is already being updated. Wait for the first request to finish before retrying.",
      409,
      "OFFLOAD_TOGGLE_IN_PROGRESS"
    );
  }

  // Lock ordering is container → offload everywhere in the offload lifecycle, so
  // a concurrent offload, reversal, or toggle for the same container queues here
  // instead of interleaving its writes with this one.
  const [lockedContainer] = await tx
    .select({
      id: containers.id,
      containerNumber: containers.containerNumber,
      status: containers.status,
      offloadDate: containers.offloadDate,
    })
    .from(containers)
    .where(and(eq(containers.id, requested.containerId), eq(containers.companyId, companyId)))
    .for("update");

  if (!lockedContainer) {
    throw new OffloadOptionalToggleError("Container not found", 404, "CONTAINER_NOT_FOUND");
  }

  const [lockedOffload] = await tx
    .select({
      id: containerOffloads.id,
      locationId: containerOffloads.locationId,
      optional: containerOffloads.optional,
      offloadedAt: containerOffloads.offloadedAt,
    })
    .from(containerOffloads)
    .where(and(eq(containerOffloads.id, offloadId), eq(containerOffloads.containerId, lockedContainer.id)))
    .for("update");

  if (!lockedOffload) {
    throw new OffloadOptionalToggleError("Offload not found", 404, "OFFLOAD_NOT_FOUND");
  }

  if (lockedOffload.optional === targetOptional) {
    // Another request already applied exactly this transition, or this is a
    // retransmission of a committed one. Reporting the state is the whole job:
    // repeating the stock and voucher effects is what doubled inventory.
    return {
      done: true as const,
      value: {
        optional: targetOptional,
        replayed: true,
        message: targetOptional ? suspendMessage() : restoreMessage(),
      } satisfies Awaited<Promise<OffloadOptionalToggleOutcome>>,
    };
  }

  const offloadItems = await tx
    .select()
    .from(containerOffloadItems)
    .where(eq(containerOffloadItems.offloadId, offloadId));

  if (offloadItems.length === 0) {
    throw new OffloadOptionalToggleError(
      "No offload items found — cannot toggle optional status",
      400,
      "OFFLOAD_NO_ITEMS"
    );
  }
  return { done: false as const, companyId, offloadId, targetOptional, lockedContainer, lockedOffload, offloadItems };
}
