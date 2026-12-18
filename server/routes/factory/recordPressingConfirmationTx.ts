// Extracted from ./registerFactoryPressingConfirmRoutes.ts
import { and, desc, eq, isNotNull, isNull } from "drizzle-orm";
import {
  factoryPressingConfirmations,
  factoryPressingCorrections,
  factoryPressingSessions,
  factoryUserProfiles,
} from "@shared/schema";
import { factoryLocalDate } from "../../services/factory/pressingShiftTime";
import { PRESSING_TIME_ZONE } from "@shared/pressingTimeZone";
import {
  ConfirmationError,
  pressingScanTime,
  safeDeviceTimestamp,
  type ConfirmInput,
} from "./factoryPressingConfirmationRoutesReceipt";
import type { DbTransaction } from "../../db";
import type { lockPressingConfirmationTx } from "./lockPressingConfirmationTx";

export async function recordPressingConfirmationTx(
  {
    machine,
    assignment,
    bale,
    operator,
  }: Pick<
    Extract<Awaited<ReturnType<typeof lockPressingConfirmationTx>>, { done: false }>,
    "machine" | "assignment" | "bale" | "operator"
  >,
  { parsed, tx, companyId, userId, reference }: PressingConfirmationInput
) {
  // The logged-in user is the production operator. No configured
  // shifts, machine downtime or performance targets participate.
  const now = new Date();
  const shiftId = null;
  const timezoneName = PRESSING_TIME_ZONE;
  const deviceCapturedAt = safeDeviceTimestamp(parsed.deviceCapturedAt);
  // A queued scan is dated when it was captured (within bounds), not on receipt.
  const scanTime = pressingScanTime(deviceCapturedAt, now);
  const productionDate = factoryLocalDate(scanTime.confirmedAt, timezoneName);
  let session: typeof factoryPressingSessions.$inferSelect | undefined;
  [session] = await tx
    .select()
    .from(factoryPressingSessions)
    .where(
      and(
        eq(factoryPressingSessions.companyId, companyId),
        eq(factoryPressingSessions.userId, userId),
        isNull(factoryPressingSessions.endedAt)
      )
    )
    .for("update");
  const matchesSessionMachineIdId = () => session && (session.machineId !== machine.id || session.assignmentId !== assignment.id);
  if (matchesSessionMachineIdId()) {
    throw new ConfirmationError(409, "PRESSING_SESSION_STALE", "Operator session is for another machine");
  }
  // Convert any legacy shift-based session to the simplified user-only
  // recording mode without altering its historical confirmations.
  if (session && session.shiftId !== shiftId) {
    await tx
      .update(factoryPressingSessions)
      .set({ endedAt: now })
      .where(and(eq(factoryPressingSessions.id, session.id), eq(factoryPressingSessions.companyId, companyId)));
    session = undefined;
  }
  if (!session) {
    [session] = await tx
      .insert(factoryPressingSessions)
      .values({
        companyId,
        userId,
        machineId: machine.id,
        assignmentId: assignment.id,
        shiftId,
        startedAt: now,
      })
      .returning();
  }
  // The database's partial unique company+bale index is the final
  // concurrency boundary across every machine, operator and calendar day.
  // ON CONFLICT DO NOTHING avoids aborting the transaction so we can
  // classify the existing confirmation into a precise 409 response.
  const [created] = await tx
    .insert(factoryPressingConfirmations)
    .values({
      companyId,
      baleId: bale.id,
      machineId: machine.id,
      assignmentId: assignment.id,
      sessionId: session.id,
      shiftId,
      userId,
      userNameSnapshot: operator.displayName?.trim() || "Display name not set",
      machineNameSnapshot: machine.name,
      referenceNumber: bale.referenceNumber,
      articleCode: bale.articleCode,
      productName: bale.productName,
      weightKg: bale.weightKg,
      requestId: parsed.requestId,
      deviceCapturedAt,
      confirmedAt: scanTime.confirmedAt,
      confirmedAtSource: scanTime.source,
      receivedAt: now,
      productionDate,
      timezoneName,
    })
    .onConflictDoNothing()
    .returning();
  if (!created) {
    const [byRequest] = await tx
      .select()
      .from(factoryPressingConfirmations)
      .where(
        and(
          eq(factoryPressingConfirmations.companyId, companyId),
          eq(factoryPressingConfirmations.requestId, parsed.requestId)
        )
      )
      .limit(1);
    const matchesRequestUserIdReference = () => byRequest &&
      byRequest.userId === userId &&
      byRequest.referenceNumber === reference &&
      byRequest.machineId === machine.id &&
      byRequest.assignmentId === assignment.id;
    if (matchesRequestUserIdReference()) {
      if (byRequest.voidedAt)
        throw new ConfirmationError(
          409,
          "PRESSING_CONFIRMATION_VOIDED",
          "That prior scan was voided; use a new request ID"
        );
      return { done: true as const, value: { row: byRequest, replayed: true } };
    }
    const [other] = await tx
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
    if (other) {
      const [otherProfile] = await tx
        .select({ displayName: factoryUserProfiles.displayName })
        .from(factoryUserProfiles)
        .where(and(eq(factoryUserProfiles.companyId, companyId), eq(factoryUserProfiles.userId, other.userId)))
        .limit(1);
      const resolvePrevious = () => ({
        confirmedAt: other.confirmedAt.toISOString(),
        machineName: other.machineNameSnapshot,
        operatorUserId: other.userId,
        operatorName: otherProfile?.displayName?.trim() || "Display name not set",
        referenceNumber: other.referenceNumber,
      });
      throw new ConfirmationError(
        409,
        "PRESSING_ALREADY_CONFIRMED",
        "Already confirmed on " + other.machineNameSnapshot + " at " + other.confirmedAt.toISOString(),
        {
          previous: resolvePrevious(),
        }
      );
    }
    throw new ConfirmationError(409, "PRESSING_REQUEST_ID_REUSED", "Request ID was already used");
  }
  // If a supervisor voided a previous scan, link the replacement to the
  // previous immutable event. This link is append-only, committed in
  // the SAME transaction as this new confirmation. A normal first scan
  // creates no correction record.
  const [voidedPrior] = await tx
    .select()
    .from(factoryPressingConfirmations)
    .where(
      and(
        eq(factoryPressingConfirmations.companyId, companyId),
        eq(factoryPressingConfirmations.baleId, bale.id),
        isNotNull(factoryPressingConfirmations.voidedAt)
      )
    )
    .orderBy(desc(factoryPressingConfirmations.voidedAt), desc(factoryPressingConfirmations.id))
    .limit(1);
  if (voidedPrior?.voidedBy) {
    const [originalCorrection] = await tx
      .select({ id: factoryPressingCorrections.id })
      .from(factoryPressingCorrections)
      .where(
        and(
          eq(factoryPressingCorrections.companyId, companyId),
          eq(factoryPressingCorrections.confirmationId, voidedPrior.id),
          eq(factoryPressingCorrections.action, "VOID")
        )
      )
      .orderBy(desc(factoryPressingCorrections.id))
      .limit(1);
    await tx.insert(factoryPressingCorrections).values({
      companyId,
      confirmationId: voidedPrior.id,
      replacementConfirmationId: created.id,
      action: "RECONFIRM",
      reason: "Replacement pressing scan after supervisor void #" + (originalCorrection?.id ?? voidedPrior.id),
      supervisorUserId: voidedPrior.voidedBy,
    });
  }
  return { done: false as const, created };
}
type PressingConfirmationInput = {
  parsed: ConfirmInput;
  tx: DbTransaction;
  companyId: number;
  userId: string;
  reference: string;
};
