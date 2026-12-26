// Extracted from ./usePressingOfflineSync.ts
import type { PressingScanOutcome } from "../bale-stock-entry/ContinuousPressingScanner";
import { type PressingQueuedScan } from "./pressingOfflineQueue";
import { factorySetupText } from "@/i18n/catalog/factory-setup";

export interface PressingQueueSnapshot {
  items: PressingQueuedScan[];
  pending: number;
  syncing: number;
  confirmed: number;
  rejected: number;
  error: string | null;
  online: boolean;
}

export const INITIAL: PressingQueueSnapshot = {
  items: [],
  pending: 0,
  syncing: 0,
  confirmed: 0,
  rejected: 0,
  error: null,
  online: true,
};

export function outcomeFromRow(row: PressingQueuedScan): PressingScanOutcome {
  if (row.state === "confirmed" && row.receipt) {
    const receipt = row.receipt;
    return {
      kind: "confirmed",
      message: receipt.replayed
        ? factorySetupText("factory-setup.pressingConfirmationRecoveredC")
        : factorySetupText("factory-setup.pressingCompletedAndSaved"),
      confirmedAt: receipt.confirmedAt,
      referenceNumber: receipt.referenceNumber,
      confirmationId: receipt.id,
      machineName: receipt.machineName,
      weightKg: receipt.weightKg,
      productionDate: receipt.productionDate,
      timezoneName: receipt.timezoneName,
    };
  }
  if (row.state === "rejected") {
    return {
      kind: row.errorCode === "PRESSING_ALREADY_CONFIRMED" ? "duplicate" : "rejected",
      message: row.lastError || factorySetupText("factory-setup.pressingConfirmationWasRejecte"),
      scannedBy: row.previousScan?.operatorName?.trim(),
    };
  }
  return {
    kind: "queued",
    message: factorySetupText("factory-setup.savedOnThisDevice"),
  };
}
