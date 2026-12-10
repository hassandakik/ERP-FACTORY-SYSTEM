/**
 * Logs which Online Retail sack operations this process has enabled when the
 * server module loads. Operators confirm a release activation from the
 * deployment logs without signing in. Only on/off states are logged.
 */
import { logger } from "../lib/logger";
import { sackConfirmationEnabled } from "../services/retail/confirm-sack-intake/confirmSackIntake";
import { sackSubmissionEnabled } from "../services/retail/planSackSubmission";
import { sackOffloadEnabled } from "../services/retail/offloadSubmittedSack";
import { sackReversalEnabled } from "../services/retail/reverse-external-pending-sack/reverseExternalPendingSack";
import { sackPaymentEnabled } from "../services/retail/factorySackPaymentContracts";

export function retailSackActivationSummary(): string {
  const states: Array<[string, boolean]> = [
    ["confirmation", sackConfirmationEnabled()],
    ["submission", sackSubmissionEnabled()],
    ["offload", sackOffloadEnabled()],
    ["reversal", sackReversalEnabled()],
    ["pairedPayment", sackPaymentEnabled()],
  ];
  return states.map(([name, enabled]) => `${name}=${enabled ? "on" : "off"}`).join(" ");
}

export function logRetailSackActivation(): void {
  logger.info(`[RetailSack] Operation activation: ${retailSackActivationSummary()}`);
}
