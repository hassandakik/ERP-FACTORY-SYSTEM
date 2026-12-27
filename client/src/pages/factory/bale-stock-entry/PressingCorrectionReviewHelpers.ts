// Extracted from ./PressingCorrectionReview.tsx
import { formatScanClock } from "@/lib/format";
import { PRESSING_TIME_ZONE } from "@shared/pressingTimeZone";

export const ROOT = "/api/factory/pressing-machines";

export type CorrectionEvent = {
  id: number;
  companyId: number;
  confirmationId: number;
  replacementConfirmationId: number | null;
  action: "VOID" | "RECONFIRM";
  reason: string;
  supervisorUserId: string;
  supervisorDisplayName?: string;
  createdAt: string;
};

export function dateTime(raw: string): string {
  return formatScanClock(new Date(raw), PRESSING_TIME_ZONE, true);
}
