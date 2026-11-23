// Extracted from ./registerFactoryPressingConfirmRoutes.ts
import { and, eq, isNull, sql } from "drizzle-orm";
import {
  factoryBales,
  factoryPressingAssignments,
  factoryPressingConfirmations,
  factoryPressingMachines,
  factoryUserProfiles,
  users,
} from "@shared/schema";
import { ConfirmationError, type ConfirmInput } from "./factoryPressingConfirmationRoutesReceipt";
import type { DbTransaction } from "../../db";

export async function handlePostFactoryPressingMachinesConfirmStep1(
  tx: DbTransaction,
  companyId: number,
  userId: string,
  parsed: ConfirmInput,
  reference: string
) {
  // Same lock ordering as the supervisor assignment endpoint: lock user
  // first, machine next, assignment last. Reassignments cannot race a
  // pressing confirmation into the wrong machine's production.
  await tx.execute(sql`SELECT pg_advisory_xact_lock(${companyId}::integer, hashtext(${userId}))`);
  const [machine] = await tx
    .select()
    .from(factoryPressingMachines)
    .where(and(eq(factoryPressingMachines.companyId, companyId), eq(factoryPressingMachines.id, parsed.machineId)))
    .for("update");
  if (!machine?.active) {
    throw new ConfirmationError(422, "PRESSING_MACHINE_INACTIVE", "Machine is inactive or no longer assigned");
  }
  const [assignment] = await tx
    .select()
    .from(factoryPressingAssignments)
    .where(
      and(
        eq(factoryPressingAssignments.companyId, companyId),
        eq(factoryPressingAssignments.id, parsed.assignmentId),
        eq(factoryPressingAssignments.machineId, machine.id),
        eq(factoryPressingAssignments.userId, userId),
        isNull(factoryPressingAssignments.unassignedAt)
      )
    )
    .for("update");
  if (!assignment) {
    throw new ConfirmationError(
      409,
      "PRESSING_ASSIGNMENT_CHANGED",
      "Your assigned machine has changed. Refresh before scanning."
    );
  }
  const [operator] = await tx
    .select({
      active: users.active,
      username: users.username,
      displayName: factoryUserProfiles.displayName,
    })
    .from(users)
    .leftJoin(
      factoryUserProfiles,
      and(eq(factoryUserProfiles.userId, users.id), eq(factoryUserProfiles.companyId, companyId))
    )
    .where(eq(users.id, userId))
    .limit(1);
  if (!operator?.active) {
    throw new ConfirmationError(403, "PRESSING_USER_INACTIVE", "Your user account is inactive");
  }

  // Return an idempotent receipt even after a race with the initial
  // pretransaction lookup. It must be the SAME actor/barcode/assignment.
  const [prior] = await tx
    .select()
    .from(factoryPressingConfirmations)
    .where(
      and(
        eq(factoryPressingConfirmations.companyId, companyId),
        eq(factoryPressingConfirmations.requestId, parsed.requestId)
      )
    )
    .limit(1);
  if (prior) {
    if (
      prior.referenceNumber !== reference ||
      prior.userId !== userId ||
      prior.machineId !== machine.id ||
      prior.assignmentId !== assignment.id
    ) {
      throw new ConfirmationError(409, "PRESSING_REQUEST_ID_REUSED", "Request ID was already used for another scan");
    }
    if (prior.voidedAt)
      throw new ConfirmationError(
        409,
        "PRESSING_CONFIRMATION_VOIDED",
        "That prior scan was voided; a new confirmation request is required"
      );
    return { done: true as const, value: { row: prior, replayed: true } };
  }

  const [bale] = await tx
    .select()
    .from(factoryBales)
    .where(
      and(
        eq(factoryBales.companyId, companyId),
        eq(factoryBales.referenceNumber, reference),
        isNull(factoryBales.deletedAt)
      )
    )
    .for("update");
  if (!bale || bale.status === "DELETED") {
    throw new ConfirmationError(404, "PRESSING_BALE_NOT_FOUND", "This reference is not an active factory item");
  }
  // Non-bale Priority products are also represented by factory_bales
  // references. Permit them through the same immutable pressing evidence
  // and duplicate-protection path, without altering stock or accounting.
  const [alreadyPressed] = await tx
    .select()
    .from(factoryPressingConfirmations)
    .where(
      and(
        eq(factoryPressingConfirmations.companyId, companyId),
        eq(factoryPressingConfirmations.baleId, bale.id),
        isNull(factoryPressingConfirmations.voidedAt)
      )
    )
    .limit(1);
  if (alreadyPressed) {
    const [priorProfile] = await tx
      .select({ displayName: factoryUserProfiles.displayName })
      .from(factoryUserProfiles)
      .where(and(eq(factoryUserProfiles.companyId, companyId), eq(factoryUserProfiles.userId, alreadyPressed.userId)))
      .limit(1);
    throw new ConfirmationError(
      409,
      "PRESSING_ALREADY_CONFIRMED",
      "Already confirmed on " + alreadyPressed.machineNameSnapshot + " at " + alreadyPressed.confirmedAt.toISOString(),
      {
        previous: {
          confirmedAt: alreadyPressed.confirmedAt.toISOString(),
          machineName: alreadyPressed.machineNameSnapshot,
          operatorUserId: alreadyPressed.userId,
          operatorName: priorProfile?.displayName?.trim() || "Display name not set",
          referenceNumber: alreadyPressed.referenceNumber,
        },
      }
    );
  }
  return { done: false as const, machine, assignment, operator, bale };
}
