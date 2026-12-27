import { db } from "../../db";
import { lockPressingConfirmationTx } from "../../routes/factory/lockPressingConfirmationTx";
import { recordPressingConfirmationTx } from "../../routes/factory/recordPressingConfirmationTx";
import { logAudit } from "../helpers/auditHelpers";
import { capturePhase9PressingTx } from "../../edge/pressingOutbox";

interface ConfirmPressingProductionInput {
  companyId: number;
  userId: string;
  parsed: {
    barcode: string;
    assignmentId: number;
    machineId: number;
    requestId: string;
    deviceCapturedAt?: string | undefined;
  };
  reference: string;
}

export function confirmPressingProduction({ companyId, userId, parsed, reference }: ConfirmPressingProductionInput) {
  return db.transaction(async (tx) => {
    const confirmationLock = await lockPressingConfirmationTx(tx, companyId, userId, parsed, reference);
    if (confirmationLock.done) return confirmationLock.value;
    const { machine, assignment, operator, bale } = confirmationLock;

    // Physical pressing is independent of inventory lifecycle. Every
    // active, non-deleted factory item is eligible for its first pressing
    // confirmation, including stocked, reserved, sold, dispatched and
    // configured non-bale Priority products.
    // The company/bale checks and lifetime duplicate guard above still apply.

    const confirmationRecord = await recordPressingConfirmationTx(
      { machine, assignment, bale, operator },
      { parsed, tx, companyId, userId, reference }
    );
    if (confirmationRecord.done) return confirmationRecord.value;
    const { created } = confirmationRecord;
    await logAudit(
      {
        userId,
        username: operator.username,
        companyId,
        action: "create",
        tableName: "factory_pressing_confirmations",
        recordId: created.id,
        recordIdentifier: created.referenceNumber,
        changes: {
          machineId: { old: null, new: created.machineId },
          assignmentId: { old: null, new: created.assignmentId },
          pressedAt: { old: null, new: created.confirmedAt.toISOString() },
        },
      },
      tx
    );
    // Phase 9: record a distinct, immutable physical-scan event inside
    // the SAME transaction as the confirmation and its audit. Failure
    // rolls the scan back; outside LAN-primary this is a no-op.
    await capturePhase9PressingTx(tx, {
      companyId,
      actorUserId: userId,
      localConfirmationId: created.id,
      requestId: created.requestId,
      baleId: created.baleId,
      machineId: created.machineId,
      assignmentId: created.assignmentId,
      referenceNumber: created.referenceNumber,
      confirmedAt: created.confirmedAt.toISOString(),
      deviceCapturedAt: created.deviceCapturedAt?.toISOString() ?? null,
      productionDate: created.productionDate,
      timezoneName: created.timezoneName,
    });
    return { row: created, replayed: false };
  });
}
