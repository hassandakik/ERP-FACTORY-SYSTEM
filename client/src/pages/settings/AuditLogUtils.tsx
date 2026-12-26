// ── Date formatting ──────────────────────────────────────────────────────────

import {
  BUSINESS_FIELD_LABELS,
  changeValue,
  fieldLabel,
  isSecurityAuditLog,
  normalizeAuditChanges,
  securityActionSummary,
  securityParts,
  type AuditChangePair,
} from "./normalizeAuditChanges";
import { fmtBusinessValue } from "./auditBusinessValueFormat";
import { MODULE_LABEL_MAP, ACTION_LABEL_MAP, type BadgeVariant } from "./AuditLogUtilsModel";
import { settingsEditLogText } from "@/i18n/catalog/settings-edit-log";
export { ALL_SUPPORTED_ACTIONS } from "./AuditLogUtilsModel";
export {
  BUSINESS_FIELD_LABELS,
  fieldLabel,
  fmtDate,
  normalizeAuditChanges,
  securityActionSummary,
} from "./normalizeAuditChanges";
export type { AuditChangePair } from "./normalizeAuditChanges";
export { fmtBusinessValue } from "./auditBusinessValueFormat";

// ── Module/table name mapping ────────────────────────────────────────────────

/** Returns a human-readable title for a database table name. */
export function tableShortName(t: string): string {
  if (!t) return settingsEditLogText("settings-edit-log.unknown");
  if (MODULE_LABEL_MAP[t]) return MODULE_LABEL_MAP[t];
  return t
    .replace(/^(factory_|payroll_|rental_|pos_)/, "")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

// ── Action labels and badge variants ─────────────────────────────────────────

/** Returns a readable label for an audit action string. */
export function actionLabel(action: string): string {
  if (!action) return "—";
  const security = securityParts(action);
  if (security) {
    const outcome = security.outcome.toLowerCase();
    if (outcome.includes("allow")) return settingsEditLogText("settings-edit-log.securityOutcomeAllowed");
    if (outcome.includes("deny") || outcome.includes("reject") || outcome.includes("block"))
      return settingsEditLogText("settings-edit-log.securityOutcomeDenied");
    return settingsEditLogText("settings-edit-log.securityEvent");
  }
  const key = action.toLowerCase();
  if (ACTION_LABEL_MAP[key]) return ACTION_LABEL_MAP[key];
  return fieldLabel(action);
}

/** Maps an audit action to a shadcn Badge variant for color-coding. */
const DESTRUCTIVE_ACTIONS = new Set(["delete", "void", "reverse", "cancel"]);
const CREATIVE_ACTIONS = new Set(["create", "approve", "restore"]);

export function actionBadgeVariant(action: string): BadgeVariant {
  const key = (action || "").toLowerCase();
  if (key.startsWith("security:")) {
    return key.includes(":denied") || key.includes(":rejected") || key.includes(":blocked")
      ? "destructive"
      : "secondary";
  }
  if (DESTRUCTIVE_ACTIONS.has(key)) return "destructive";
  if (CREATIVE_ACTIONS.has(key)) return "default";
  return "secondary";
}

// ── Record / diff helpers ────────────────────────────────────────────────────

export function isItemDiffKey(field: string): boolean {
  return /^item_(added|removed|changed)_/.test(field);
}

function securityRecordLabel(log: Record<string, unknown> | null | undefined): string {
  const changes = normalizeAuditChanges(log);
  const targetType = changeValue(changes, "targetType");
  const targetId = changeValue(changes, "targetId");
  if (targetType) {
    return `${fieldLabel(String(targetType))}${targetId ? ` #${targetId}` : ""}`;
  }
  return securityActionSummary(log);
}

export function getRecordLabel(log: Record<string, unknown> | null | undefined): string {
  if (isSecurityAuditLog(log)) return securityRecordLabel(log);

  if (log?.recordIdentifier) {
    const id = String(log.recordIdentifier);
    if (id.length <= 60) return id;
    return id.slice(0, 58) + "…";
  }
  if (log?.recordId) return `${tableShortName(String(log.tableName ?? ""))} #${log.recordId}`;
  return tableShortName(String(log?.tableName ?? ""));
}

function fallbackDetails(action: string): string {
  const key = String(action || "").toLowerCase();
  const messages: Record<string, string> = {
    create: settingsEditLogText("settings-edit-log.recordCreated"),
    update: settingsEditLogText("settings-edit-log.recordUpdated"),
    delete: settingsEditLogText("settings-edit-log.recordDeleted"),
    restore: settingsEditLogText("settings-edit-log.recordRestored"),
    reverse: settingsEditLogText("settings-edit-log.transactionReversed"),
    void: settingsEditLogText("settings-edit-log.transactionVoided"),
    return: settingsEditLogText("settings-edit-log.saleReturned"),
    recalculate: settingsEditLogText("settings-edit-log.valuesRecalculated"),
    repair: settingsEditLogText("settings-edit-log.historicalDataRepaired"),
    import: settingsEditLogText("settings-edit-log.dataImported"),
    export: settingsEditLogText("settings-edit-log.dataExported"),
    send_whatsapp: settingsEditLogText("settings-edit-log.sentToWhatsapp"),
    send_email: settingsEditLogText("settings-edit-log.sentByEmail"),
    approve: settingsEditLogText("settings-edit-log.recordApproved"),
    cancel: settingsEditLogText("settings-edit-log.recordCancelled"),
    offload: settingsEditLogText("settings-edit-log.containerOffloaded"),
    transfer: settingsEditLogText("settings-edit-log.stockTransferred"),
    adjust: settingsEditLogText("settings-edit-log.valueAdjusted"),
    login: settingsEditLogText("settings-edit-log.userLoggedIn"),
    permission_change: settingsEditLogText("settings-edit-log.userPermissionsChanged"),
    settings_change: settingsEditLogText("settings-edit-log.companySettingsChanged"),
  };
  return (
    messages[key] ||
    settingsEditLogText("settings-edit-log.activityRecorded", { actionLabel: String(actionLabel(action)) })
  );
}

function securityDetailsSentence(log: Record<string, unknown> | null | undefined): string {
  const changes = normalizeAuditChanges(log);
  const reason = changeValue(changes, "reasonCode") ?? changeValue(changes, "reason");
  return reason
    ? `${securityActionSummary(log)} — ${fmtBusinessValue("reasonCode", reason)}`
    : securityActionSummary(log);
}

/** Number of rows on the new side of a list change, else on the old side. */
function changedListLength(pair: AuditChangePair | undefined): number {
  return Array.isArray(pair?.new) ? pair.new.length : Array.isArray(pair?.old) ? pair.old.length : 0;
}

function scalarChangeSummary(changes: Record<string, AuditChangePair>, key: string): string {
  const label = BUSINESS_FIELD_LABELS[key] || fieldLabel(key);
  const pair = changes[key] || {};
  const hasOld = pair.old !== undefined && pair.old !== null;
  const hasNew = pair.new !== undefined && pair.new !== null;
  if (hasOld && hasNew && JSON.stringify(pair.old) !== JSON.stringify(pair.new)) {
    return `${label}: ${fmtBusinessValue(key, pair.old)} → ${fmtBusinessValue(key, pair.new)}`;
  }
  return `${label}: ${fmtBusinessValue(key, hasNew ? pair.new : pair.old)}`;
}

function scalarChangeParts(changes: Record<string, AuditChangePair>, scalarKeys: string[]): string[] {
  if (scalarKeys.length === 0) return [];
  const parts = [
    scalarKeys
      .slice(0, 3)
      .map((key) => scalarChangeSummary(changes, key))
      .join("; "),
  ];
  if (scalarKeys.length > 3)
    parts.push(settingsEditLogText("settings-edit-log.more", { value: String(scalarKeys.length - 3) }));
  return parts;
}

function changeCountParts(itemChangeCount: number, structuredItemCount: number, entryCount: number): string[] {
  const parts: string[] = [];
  if (itemChangeCount > 0) {
    parts.push(
      settingsEditLogText("settings-edit-log.itemChanges", {
        count: Number(itemChangeCount),
        itemChangeCount: String(itemChangeCount),
      })
    );
  }
  if (structuredItemCount > 0) {
    parts.push(
      settingsEditLogText("settings-edit-log.items3", {
        count: Number(structuredItemCount),
        structuredItemCount: String(structuredItemCount),
      })
    );
  }
  if (entryCount > 0)
    parts.push(
      settingsEditLogText("settings-edit-log.accountingEntries", {
        count: Number(entryCount),
        entryCount: String(entryCount),
      })
    );
  return parts;
}

export function getDetailsSentence(log: Record<string, unknown> | null | undefined): string {
  if (isSecurityAuditLog(log)) return securityDetailsSentence(log);

  const changes = normalizeAuditChanges(log);
  const allKeys = Object.keys(changes);
  if (allKeys.length === 0) return fallbackDetails(String(log?.action ?? ""));

  const structuredItemKey = ["items", "lines", "lineItems", "affectedItems"].find((key) => changes[key]);
  const scalarKeys = allKeys.filter(
    (key) => key !== "entries" && !["items", "lines", "lineItems", "affectedItems"].includes(key) && !isItemDiffKey(key)
  );
  const itemKeys = allKeys.filter((key) => isItemDiffKey(key));
  const structuredItemCount = changedListLength(structuredItemKey ? changes[structuredItemKey] : undefined);
  const entryCount = changedListLength(changes.entries);
  const parts = [
    ...scalarChangeParts(changes, scalarKeys),
    ...changeCountParts(itemKeys.length, structuredItemCount, entryCount),
  ];

  return parts.length > 0 ? parts.join(" — ") : fallbackDetails(String(log?.action ?? ""));
}
