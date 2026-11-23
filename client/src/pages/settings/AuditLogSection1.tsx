// Extracted from ./AuditLogAuditLog.tsx
import { Badge } from "@/components/ui/badge";
import { ErpMobileRecordCard, ErpMobileRecordGroup, ErpMobileRecordList } from "@/components/ui/erp-mobile-records";
import { actionBadgeVariant, actionLabel, tableShortName } from "./AuditLogUtils";
import type { SettingsAuditLogRow } from "./settingsTypes";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";

export function AuditLogSection1({
  dateLabel,
  logs,
  setSelectedLog,
}: {
  dateLabel: string;
  logs: SettingsAuditLogRow[];
  setSelectedLog: Dispatch<SetStateAction<SettingsAuditLogRow | null>>;
}) {
  return (
    <ErpMobileRecordGroup label={dateLabel} meta={logs.length}>
      <ErpMobileRecordList>
        {logs.map((log) => {
          const time = new Date(log.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
          const moduleName = log.moduleLabel || tableShortName(log.tableName);
          return (
            <ErpMobileRecordCard
              key={log.id}
              data-testid={`activity-card-${log.id}`}
              title={moduleName}
              subtitle={
                <>
                  <span className="font-mono tabular-nums">{time}</span>
                  {" · "}
                  {log.username || (log.userId ? `User #${String(log.userId).slice(0, 8)}` : "Unknown")}
                </>
              }
              badges={
                <Badge variant={actionBadgeVariant(log.action)} className="text-[11px] leading-tight">
                  {actionLabel(log.action)}
                </Badge>
              }
              fields={[]}
              onOpen={() => setSelectedLog(log)}
              openLabel={`Open activity: ${actionLabel(log.action)} ${moduleName}`}
            />
          );
        })}
      </ErpMobileRecordList>
    </ErpMobileRecordGroup>
  );
}
