// Extracted from ./AuditLogAuditLog.tsx
import { Fragment } from "react";
import { CalendarDays } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { TableCell, TableRow } from "@/components/ui/table";
import { actionBadgeVariant, actionLabel, tableShortName } from "./AuditLogUtils";
import type { SettingsAuditLogRow } from "./settingsTypes";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";

export function AuditLogSection2({
  dateLabel,
  logs,
  setSelectedLog,
}: {
  dateLabel: string;
  logs: SettingsAuditLogRow[];
  setSelectedLog: Dispatch<SetStateAction<SettingsAuditLogRow | null>>;
}) {
  return (
    <Fragment>
      <TableRow className="bg-muted/20 hover:bg-muted/20 pointer-events-none select-none border-y">
        <TableCell colSpan={4} className="py-2.5 px-5 font-semibold text-sm text-foreground">
          <span className="flex items-center gap-2">
            <CalendarDays className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
            {dateLabel}
            <span className="ml-1 text-[11px] font-normal text-muted-foreground">
              {logs.length} {logs.length === 1 ? "activity" : "activities"}
            </span>
          </span>
        </TableCell>
      </TableRow>

      {logs.map((log) => (
        <TableRow
          key={log.id}
          className="cursor-pointer border-b last:border-b-0 hover:bg-muted/30 transition-colors"
          onClick={() => setSelectedLog(log)}
          title="Open activity"
        >
          <TableCell className="py-3 pl-5 text-xs font-mono tabular-nums text-muted-foreground whitespace-nowrap">
            {new Date(log.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
          </TableCell>
          <TableCell className="py-3 text-sm font-medium">
            {log.username || (log.userId ? `User #${String(log.userId).slice(0, 8)}` : "Unknown")}
          </TableCell>
          <TableCell className="py-3">
            <Badge
              variant={actionBadgeVariant(log.action)}
              className="text-[11px] min-h-5 max-w-[140px] whitespace-normal wrap-break-word leading-tight"
            >
              {actionLabel(log.action)}
            </Badge>
          </TableCell>
          <TableCell className="py-3 pr-5 text-sm text-muted-foreground">
            {log.moduleLabel || tableShortName(log.tableName)}
          </TableCell>
        </TableRow>
      ))}
    </Fragment>
  );
}
