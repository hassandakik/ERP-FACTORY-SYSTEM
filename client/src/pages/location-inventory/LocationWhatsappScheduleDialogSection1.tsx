// Extracted from ./LocationWhatsappScheduleDialogView.tsx
import { releaseDebtEnglish } from "@/i18n/finalCloseoutTranslations";
import { cn } from "@/lib/utils";
import { formatDateTime, type ScheduleConfig } from "./scheduleStatus";
import type { QueryObserverSuccessResult } from "@tanstack/query-core";
import type { QueryObserverPendingResult } from "@tanstack/query-core";
import type { QueryObserverPlaceholderResult } from "@tanstack/query-core";
import type { LucideIcon } from "lucide-react";

export function LocationWhatsappScheduleDialogSection1({
  scheduleQuery,
  operationalStatus,
  OperationalIcon,
}: {
  scheduleQuery:
    | QueryObserverSuccessResult<ScheduleConfig, Error>
    | QueryObserverPendingResult<ScheduleConfig, Error>
    | QueryObserverPlaceholderResult<ScheduleConfig, Error>;
  operationalStatus: { label: string; Icon: LucideIcon; className: string } | null;
  OperationalIcon: LucideIcon | undefined;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <div className="rounded-md border p-3">
        <p className="text-xs text-muted-foreground">{releaseDebtEnglish("Next automatic send")}</p>
        <p className="text-sm font-medium mt-1">
          {scheduleQuery.data?.enabled ? formatDateTime(scheduleQuery.data.nextSendAt) : "Automatic sending off"}
        </p>
      </div>
      <div className="rounded-md border p-3">
        <p className="text-xs text-muted-foreground">{releaseDebtEnglish("Last attempt")}</p>
        <p className="text-sm font-medium mt-1">{formatDateTime(scheduleQuery.data?.lastAttemptAt ?? null)}</p>
        {operationalStatus && OperationalIcon && (
          <p className={cn("text-xs mt-1 inline-flex items-center gap-1", operationalStatus.className)}>
            <OperationalIcon className="h-3.5 w-3.5" /> {operationalStatus.label}
          </p>
        )}
      </div>
      <div className="rounded-md border p-3">
        <p className="text-xs text-muted-foreground">{releaseDebtEnglish("Last successful auto-send")}</p>
        <p className="text-sm font-medium mt-1">{formatDateTime(scheduleQuery.data?.lastSentAt ?? null)}</p>
      </div>
    </div>
  );
}
