import { formatDateTime } from "@/lib/format";
// Extracted from ./AuditLogDialog.tsx to keep that module under the source-size cap.
import type { ReactNode } from "react";
import {
  BUSINESS_FIELD_LABELS,
  fieldLabel,
  fmtBusinessValue,
  getRecordLabel,
  normalizeAuditChanges,
  securityActionSummary,
  tableShortName,
  type AuditChangePair,
} from "./AuditLogUtils";
import { describeRevisionItem, RevisionItemRow, revisionItemsGridColumns } from "./AuditLogRevisionItemRow";
import { isSecurityAuditLog } from "./normalizeAuditChanges";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsEditLogCatalog, settingsEditLogText } from "@/i18n/catalog/settings-edit-log";

export type AuditJson = unknown;

export type AuditEntry = {
  account?: unknown;
  debit?: unknown;
  credit?: unknown;
  narration?: unknown;
  [key: string]: unknown;
};

export type AuditItem = {
  stockItemId?: unknown;
  stockItemName?: unknown;
  itemName?: unknown;
  code?: unknown;
  sourceLocationId?: unknown;
  sourceLocationName?: unknown;
  originalQuantity?: unknown;
  quantity?: unknown;
  newQuantity?: unknown;
  delta?: unknown;
  rate?: unknown;
  unitPrice?: unknown;
  totalAmount?: unknown;
  [key: string]: unknown;
};

export function RevisionItemsTable({ items, label }: { items: AuditItem[]; label?: string }) {
  const { t } = useModuleTranslation(settingsEditLogCatalog);
  if (items.length === 0) return null;
  const showRate = items.some((item) => item.rate !== undefined || item.unitPrice !== undefined);
  const showTotal = items.some((item) => item.totalAmount !== undefined);
  const gridColumns = revisionItemsGridColumns(showRate, showTotal);

  return (
    <div className="space-y-1.5">
      {label && <p className="text-xs font-medium text-muted-foreground">{label}</p>}
      <div className="overflow-x-auto rounded-md border">
        <div
          className={`grid min-w-[680px] ${gridColumns} gap-2 bg-muted/40 px-3 py-2 text-[11px] font-medium text-muted-foreground`}
        >
          <span>{t("settings-edit-log.item")}</span>
          <span>{t("settings-edit-log.source")}</span>
          <span className="text-end">{t("settings-edit-log.before")}</span>
          <span className="text-end">{t("settings-edit-log.after")}</span>
          <span className="text-end">{t("settings-edit-log.change")}</span>
          {showRate && <span className="text-end">{t("settings-edit-log.rate")}</span>}
          {showTotal && <span className="text-end">{t("settings-edit-log.total")}</span>}
        </div>
        {items.map((item, index) => {
          const view = describeRevisionItem(item, index);
          return (
            <RevisionItemRow
              key={view.key}
              item={item}
              view={view}
              gridColumns={gridColumns}
              showRate={showRate}
              showTotal={showTotal}
            />
          );
        })}
      </div>
    </div>
  );
}

function entryChanged(old: AuditEntry, entry: AuditEntry): boolean {
  return (
    parseFloat(String(old.debit || "0")) !== parseFloat(String(entry.debit || "0")) ||
    parseFloat(String(old.credit || "0")) !== parseFloat(String(entry.credit || "0")) ||
    String(old.narration ?? "") !== String(entry.narration ?? "")
  );
}

/** Entries by account; a voucher can post several lines to one account, so repeats keep their own key. */
function entriesByAccount(entries: AuditEntry[]): Map<string, AuditEntry> {
  const seen = new Map<string, number>();
  return new Map(
    entries.map((entry) => {
      const account = String(entry.account || settingsEditLogText("settings-edit-log.unknownAccount"));
      const line = (seen.get(account) ?? 0) + 1;
      seen.set(account, line);
      return [line === 1 ? account : `${account} (${line})`, entry];
    })
  );
}

export function compareEntries(oldArr: AuditEntry[], newArr: AuditEntry[]) {
  const oldMap = entriesByAccount(oldArr);
  const newMap = entriesByAccount(newArr);
  const added = [];
  const removed = [];
  const changed: Array<{ account: string; old: AuditEntry; new: AuditEntry }> = [];

  for (const [account, entry] of newMap) {
    const old = oldMap.get(account);
    if (!old) {
      added.push(entry);
      continue;
    }
    if (entryChanged(old, entry)) {
      changed.push({ account, old, new: entry });
    }
  }

  for (const [account, entry] of oldMap) {
    if (!newMap.has(account)) removed.push(entry);
  }

  return { added, removed, changed };
}

const SENTENCE_ACTIONS = [
  "create",
  "update",
  "delete",
  "restore",
  "reverse",
  "void",
  "return",
  "recalculate",
  "repair",
  "import",
  "export",
  "send_whatsapp",
  "send_email",
  "approve",
  "cancel",
  "offload",
  "transfer",
  "adjust",
  "login",
  "permission_change",
  "settings_change",
] as const;

function sentenceKey(action: string) {
  const known = SENTENCE_ACTIONS.find((name) => name === action);
  return known ? (`settings-edit-log.sentence.${known}` as const) : "settings-edit-log.sentence.other";
}

function auditUserLabel(log: Record<string, unknown>): unknown {
  return log.username && log.username !== "unknown"
    ? log.username
    : log.userId
      ? settingsEditLogText("settings-edit-log.userNumber", { id: String(log.userId).slice(0, 8) })
      : settingsEditLogText("settings-edit-log.unknownUser");
}

function auditVoucherType(changes: Record<string, AuditChangePair>): string {
  const voucherTypeRaw =
    changes.voucherType?.new ?? changes.voucherType?.old ?? changes.type?.new ?? changes.type?.old ?? "";
  return typeof voucherTypeRaw === "string" ? voucherTypeRaw : String(voucherTypeRaw ?? "");
}

/** "<voucher type> <module>" (singular module name), or just the module when no voucher type was recorded. */
function auditSubject(log: Record<string, unknown>, changes: Record<string, AuditChangePair>): string {
  const voucherType = auditVoucherType(changes);
  const moduleName = tableShortName(String(log.tableName ?? "")).replace(/s$/, "");
  return voucherType ? `${voucherType} ${moduleName.toLowerCase()}` : moduleName.toLowerCase();
}

export function getHeaderSentence(log: Record<string, unknown>): string {
  const user = auditUserLabel(log);

  if (isSecurityAuditLog(log)) {
    return settingsEditLogText("settings-edit-log.securitySentence", {
      user: String(user),
      summary: securityActionSummary(log),
      date: formatDateTime(String(log.createdAt ?? ""), { placeholder: "—" }),
    });
  }

  const changes = normalizeAuditChanges(log);
  const actionKey = String(log.action ?? "").toLowerCase();
  const subject = auditSubject(log, changes);
  const record = getRecordLabel(log);
  const recordPart = record && record !== tableShortName(String(log.tableName ?? "")) ? ` ${record}` : "";
  return settingsEditLogText(sentenceKey(actionKey), {
    user: String(user),
    subject: `${subject}${recordPart}`,
    date: formatDateTime(String(log.createdAt ?? ""), { placeholder: "—" }),
  });
}

export function StructuredValue({
  field,
  value,
  depth = 0,
}: {
  field: string;
  value: AuditJson;
  depth?: number;
}): ReactNode {
  const { t, tNode } = useModuleTranslation(settingsEditLogCatalog);
  if (value === null || value === undefined || value === "") {
    return <span className="text-muted-foreground">—</span>;
  }

  if (depth >= 4) {
    return <span className="break-all whitespace-pre-wrap">{JSON.stringify(value)}</span>;
  }

  if (Array.isArray(value)) {
    if (value.length === 0) return <span className="text-muted-foreground">{t("settings-edit-log.none")}</span>;
    if (value.every((item) => item === null || ["string", "number", "boolean"].includes(typeof item))) {
      return (
        <span className="wrap-break-word whitespace-pre-wrap">{value.map((item) => String(item)).join(", ")}</span>
      );
    }
    return (
      <div className="space-y-2 min-w-0">
        {value.map((item, index) => (
          <div key={index} className="rounded-sm border bg-background/60 p-2 min-w-0">
            <div className="text-[11px] font-medium text-muted-foreground mb-1">
              {tNode("settings-edit-log.item2", { value: index + 1 })}
            </div>
            <StructuredValue field={`${field}_${index}`} value={item} depth={depth + 1} />
          </div>
        ))}
      </div>
    );
  }

  if (typeof value === "object") {
    const entries = Object.entries(value);
    if (entries.length === 0) return <span className="text-muted-foreground">—</span>;
    return (
      <div className="rounded-sm border bg-background/60 divide-y min-w-0">
        {entries.map(([nestedField, nestedValue]) => (
          <div
            key={nestedField}
            className="grid grid-cols-[minmax(100px,150px)_minmax(0,1fr)] gap-3 px-2.5 py-2 text-xs min-w-0 max-sm:grid-cols-1 max-sm:gap-1"
          >
            <span className="text-muted-foreground wrap-break-word">
              {BUSINESS_FIELD_LABELS[nestedField] || fieldLabel(nestedField)}
            </span>
            <div className="min-w-0 wrap-break-word whitespace-pre-wrap">
              <StructuredValue field={nestedField} value={nestedValue} depth={depth + 1} />
            </div>
          </div>
        ))}
      </div>
    );
  }

  return <span className="wrap-break-word whitespace-pre-wrap">{fmtBusinessValue(field, value)}</span>;
}
