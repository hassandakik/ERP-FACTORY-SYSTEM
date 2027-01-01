import { CalendarDays } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { DataTableColumn } from "@/components/ui/data-table";
import { settingsEditLogText } from "@/i18n/catalog/settings-edit-log";
import { cn } from "@/lib/utils";
import { actionBadgeVariant, actionLabel, tableShortName } from "./AuditLogUtils";
import type { SettingsAuditLogRow } from "./settingsTypes";
import { formatTime } from "@/lib/format/dates";

interface AuditLogDay {
  dateKey: string;
  dateLabel: string;
  logs: SettingsAuditLogRow[];
}

/** A line of the edit log: the heading of a day, or one activity of that day. */
export type AuditLogTableRow = ({ kind: "day" } & AuditLogDay) | { kind: "log"; log: SettingsAuditLogRow };

export function auditLogRows(days: readonly AuditLogDay[]): AuditLogTableRow[] {
  return days.flatMap((day): AuditLogTableRow[] => [
    { kind: "day", ...day },
    ...day.logs.map((log): AuditLogTableRow => ({ kind: "log", log })),
  ]);
}

function DayHeading({ day }: { day: AuditLogDay }) {
  return (
    <span className="flex items-center gap-2">
      <CalendarDays className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
      {day.dateLabel}
      <span className="ms-1 text-[11px] font-normal text-muted-foreground">
        {day.logs.length}{" "}
        {day.logs.length === 1
          ? settingsEditLogText("settings-edit-log.activity")
          : settingsEditLogText("settings-edit-log.activities2")}
      </span>
    </span>
  );
}

function logUser(log: SettingsAuditLogRow): string {
  if (log.username) return log.username;
  return log.userId
    ? settingsEditLogText("settings-edit-log.user2", { userId: String(log.userId).slice(0, 8) })
    : settingsEditLogText("settings-edit-log.unknown");
}

/** A column of the activities; under a day heading its cell gives way to the heading. */
function logColumn(
  id: string,
  header: string,
  look: { headerClassName?: string; className?: string },
  cell: (log: SettingsAuditLogRow) => React.ReactNode
): DataTableColumn<AuditLogTableRow> {
  return {
    id,
    header,
    headerClassName: cn(
      "h-10 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground",
      look.headerClassName
    ),
    className: cn("py-3", look.className),
    rowSpan: (row) => (row.kind === "day" ? 0 : 1),
    cell: (row) => (row.kind === "log" ? cell(row.log) : null),
  };
}

export function auditLogColumns(): DataTableColumn<AuditLogTableRow>[] {
  return [
    {
      id: "time",
      header: settingsEditLogText("settings-edit-log.time"),
      headerClassName: "w-[150px] h-10 ps-5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground",
      className: (row) =>
        row.kind === "day"
          ? "py-2.5 px-5 font-semibold text-sm text-foreground"
          : "py-3 ps-5 text-xs font-mono tabular-nums text-muted-foreground whitespace-nowrap",
      cellProps: (row) => ({ colSpan: row.kind === "day" ? 4 : undefined }),
      cell: (row) => (row.kind === "day" ? <DayHeading day={row} /> : formatTime(row.log.createdAt)),
    },
    logColumn(
      "user",
      settingsEditLogText("settings-edit-log.user"),
      { headerClassName: "w-[220px]", className: "text-sm font-medium" },
      logUser
    ),
    logColumn("action", settingsEditLogText("settings-edit-log.action"), { headerClassName: "w-[170px]" }, (log) => (
      <Badge
        variant={actionBadgeVariant(log.action)}
        className="text-[11px] min-h-5 max-w-[140px] whitespace-normal wrap-break-word leading-tight"
      >
        {actionLabel(log.action)}
      </Badge>
    )),
    logColumn(
      "module",
      settingsEditLogText("settings-edit-log.module"),
      { headerClassName: "pe-5", className: "pe-5 text-sm text-muted-foreground" },
      (log) => log.moduleLabel || tableShortName(log.tableName)
    ),
  ];
}
