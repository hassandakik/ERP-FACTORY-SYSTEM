// Extracted from ./AuditLog.tsx to keep that module under the source-size cap.
import { interfaceLocale } from "@/lib/format/formatSettings";
import type { SettingsAuditLogRow } from "./settingsTypes";

import { toIsoLocalDate } from "@/lib/format/dates";
import { settingsEditLogText } from "@/i18n/catalog/settings-edit-log";
export const ACTION_FILTER_OPTIONS: { label: string; value: string }[] = [
  {
    get label() {
      return settingsEditLogText("settings-edit-log.allActivity");
    },
    value: "all",
  },
  {
    get label() {
      return settingsEditLogText("settings-edit-log.created");
    },
    value: "create",
  },
  {
    get label() {
      return settingsEditLogText("settings-edit-log.edited");
    },
    value: "update",
  },
  {
    get label() {
      return settingsEditLogText("settings-edit-log.deleted");
    },
    value: "delete",
  },
  {
    get label() {
      return settingsEditLogText("settings-edit-log.restored");
    },
    value: "restore",
  },
  {
    get label() {
      return settingsEditLogText("settings-edit-log.reversedVoided");
    },
    value: "reverse,void",
  },
  {
    get label() {
      return settingsEditLogText("settings-edit-log.recalculatedRepaired");
    },
    value: "recalculate,repair",
  },
  {
    get label() {
      return settingsEditLogText("settings-edit-log.imports");
    },
    value: "import",
  },
  {
    get label() {
      return settingsEditLogText("settings-edit-log.exports");
    },
    value: "export",
  },
  {
    get label() {
      return settingsEditLogText("settings-edit-log.sentToWhatsappEmail");
    },
    value: "send_whatsapp,send_email",
  },
  {
    get label() {
      return settingsEditLogText("settings-edit-log.approvalsCancellations");
    },
    value: "approve,cancel",
  },
  {
    get label() {
      return settingsEditLogText("settings-edit-log.transfersAdjustments");
    },
    value: "transfer,adjust,offload",
  },
  {
    get label() {
      return settingsEditLogText("settings-edit-log.settingsPermissions");
    },
    value: "settings_change,permission_change",
  },
  {
    get label() {
      return settingsEditLogText("settings-edit-log.updatesDeletes");
    },
    value: "update,delete",
  },
];

type DayGroup = {
  dateKey: string;
  dateLabel: string;
  logs: SettingsAuditLogRow[];
};

export function groupLogsByDay(logs: SettingsAuditLogRow[]): DayGroup[] {
  const dayMap = new Map<string, SettingsAuditLogRow[]>();

  for (const log of logs) {
    const date = new Date(log.createdAt);
    const dateKey = toIsoLocalDate(date);
    let dayLogs = dayMap.get(dateKey);
    if (!dayLogs) {
      dayLogs = [];
      dayMap.set(dateKey, dayLogs);
    }
    dayLogs.push(log);
  }

  return [...dayMap.entries()].map(([dateKey, dayLogs]) => {
    const [year, month, day] = dateKey.split("-").map(Number);
    const date = new Date(year, month - 1, day);
    return {
      dateKey,
      dateLabel: date.toLocaleDateString(interfaceLocale(), {
        weekday: "long",
        year: "numeric",
        month: "long",
        day: "numeric",
      }),
      logs: dayLogs,
    };
  });
}

export interface AuditLogProps {
  /** Initial action filter value. "all" = no action restriction. Default: "update,delete" */
  defaultActions?: string;
  /** "settings" = original compact view; "daybook" = full activity view. Default: "settings" */
  context?: "settings" | "daybook";
  /** Whether to show the Card heading. Default: false */
  showHeading?: boolean;
}
