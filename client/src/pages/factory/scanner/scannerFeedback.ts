import { factorySetupText } from "@/i18n/catalog/factory-setup";
/** UI-only scan feedback. Never treat a locally queued scan as confirmed. */
export type FactoryScanUiState = "confirmed" | "duplicate" | "rejected" | "queued" | "syncing" | "pending";
export function factoryScanStateLabel(state: FactoryScanUiState): string {
  switch (state) {
    case "confirmed":
      return factorySetupText("factory-setup.serverConfirmed");
    case "duplicate":
      return factorySetupText("factory-setup.alreadyScanned");
    case "rejected":
      return factorySetupText("factory-setup.rejected");
    case "syncing":
      return factorySetupText("factory-setup.sending");
    case "queued":
    case "pending":
      return factorySetupText("factory-setup.savedLocallyPending");
  }
}
/** Only server receipts count as confirmed; retries must not produce new counts. */
export function factoryScanIsConfirmed(state: FactoryScanUiState): boolean {
  return state === "confirmed";
}
