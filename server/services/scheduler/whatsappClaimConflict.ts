import type { ScheduledWhatsAppClaim } from "./claimScheduledWhatsAppOccurrence";
import { logger } from "../../lib/logger";

export function recordClaimConflict(claim: ScheduledWhatsAppClaim | null, recipientKey: string) {
  if (claim) {
    logger.info("[ContainersWA] Occurrence already owned or completed — skipping.", {
      occurrenceKey: claim.occurrenceKey,
      recipient: recipientKey,
      result: claim.status,
    });
  }
}
