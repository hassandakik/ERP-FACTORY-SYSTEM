import { interfaceLocale } from "@/lib/format/formatSettings";
import { settingsEditLogText, type SettingsEditLogMessageKey } from "@/i18n/catalog/settings-edit-log";
// Extracted from ./AuditLogUtils.tsx to keep that module under the source-size cap.

export function fmtDate(d: string | number | Date) {
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return "—";
  return (
    dt.toLocaleDateString(interfaceLocale(), { month: "short", day: "numeric", year: "numeric" }) +
    " " +
    dt.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })
  );
}

// ── Field label helpers ──────────────────────────────────────────────────────

export function fieldLabel(key: string) {
  return key
    .replace(/([A-Z])/g, " $1")
    .replace(/[._:-]+/g, " ")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .replace(/\s+/g, " ")
    .trim();
}

export const BUSINESS_FIELD_LABELS: Record<string, string> = {
  get voucherType() {
    return settingsEditLogText("settings-edit-log.field.voucherType");
  },
  get voucherNumber() {
    return settingsEditLogText("settings-edit-log.field.voucherNumber");
  },
  get date() {
    return settingsEditLogText("settings-edit-log.field.date");
  },
  get chargeDate() {
    return settingsEditLogText("settings-edit-log.field.chargeDate");
  },
  get occurredAt() {
    return settingsEditLogText("settings-edit-log.field.occurredAt");
  },
  get amount() {
    return settingsEditLogText("settings-edit-log.field.amount");
  },
  get totalAmount() {
    return settingsEditLogText("settings-edit-log.field.totalAmount");
  },
  get description() {
    return settingsEditLogText("settings-edit-log.field.description");
  },
  get narration() {
    return settingsEditLogText("settings-edit-log.field.narration");
  },
  get location() {
    return settingsEditLogText("settings-edit-log.field.location");
  },
  get optional() {
    return settingsEditLogText("settings-edit-log.field.optional");
  },
  get ledgerAccount() {
    return settingsEditLogText("settings-edit-log.field.ledgerAccount");
  },
  get debitAccount() {
    return settingsEditLogText("settings-edit-log.field.debitAccount");
  },
  get creditAccount() {
    return settingsEditLogText("settings-edit-log.field.creditAccount");
  },
  get cashAccount() {
    return settingsEditLogText("settings-edit-log.field.cashAccount");
  },
  get customer() {
    return settingsEditLogText("settings-edit-log.field.customer");
  },
  get supplier() {
    return settingsEditLogText("settings-edit-log.field.supplier");
  },
  get paymentMethod() {
    return settingsEditLogText("settings-edit-log.field.paymentMethod");
  },
  get currency() {
    return settingsEditLogText("settings-edit-log.field.currency");
  },
  get fxRate() {
    return settingsEditLogText("settings-edit-log.field.fxRate");
  },
  get exchangeRate() {
    return settingsEditLogText("settings-edit-log.field.exchangeRate");
  },
  get sourceLocation() {
    return settingsEditLogText("settings-edit-log.field.sourceLocation");
  },
  get destinationLocation() {
    return settingsEditLogText("settings-edit-log.field.destinationLocation");
  },
  get company() {
    return settingsEditLogText("settings-edit-log.field.company");
  },
  get companyId() {
    return settingsEditLogText("settings-edit-log.field.companyId");
  },
  get reference() {
    return settingsEditLogText("settings-edit-log.field.reference");
  },
  get referenceNumber() {
    return settingsEditLogText("settings-edit-log.field.referenceNumber");
  },
  get newReferenceNumber() {
    return settingsEditLogText("settings-edit-log.field.newReferenceNumber");
  },
  get name() {
    return settingsEditLogText("settings-edit-log.field.name");
  },
  get status() {
    return settingsEditLogText("settings-edit-log.field.optional");
  },
  get type() {
    return settingsEditLogText("settings-edit-log.field.type");
  },
  get saleType() {
    return settingsEditLogText("settings-edit-log.field.saleType");
  },
  get balance() {
    return settingsEditLogText("settings-edit-log.field.balance");
  },
  get phone() {
    return settingsEditLogText("settings-edit-log.field.phone");
  },
  get email() {
    return settingsEditLogText("settings-edit-log.field.email");
  },
  get address() {
    return settingsEditLogText("settings-edit-log.field.address");
  },
  get contactPerson() {
    return settingsEditLogText("settings-edit-log.field.contactPerson");
  },
  get notes() {
    return settingsEditLogText("settings-edit-log.field.notes");
  },
  get paymentTerms() {
    return settingsEditLogText("settings-edit-log.field.paymentTerms");
  },
  get taxNumber() {
    return settingsEditLogText("settings-edit-log.field.taxNumber");
  },
  get code() {
    return settingsEditLogText("settings-edit-log.field.code");
  },
  get unit() {
    return settingsEditLogText("settings-edit-log.field.unit");
  },
  get category() {
    return settingsEditLogText("settings-edit-log.field.category");
  },
  get quantity() {
    return settingsEditLogText("settings-edit-log.field.quantity");
  },
  get weight() {
    return settingsEditLogText("settings-edit-log.field.weight");
  },
  get unitPrice() {
    return settingsEditLogText("settings-edit-log.field.unitPrice");
  },
  get total() {
    return settingsEditLogText("settings-edit-log.field.total");
  },
  get itemCount() {
    return settingsEditLogText("settings-edit-log.field.itemCount");
  },
  get changedItemCount() {
    return settingsEditLogText("settings-edit-log.field.changedItemCount");
  },
  get appliedRevisionCount() {
    return settingsEditLogText("settings-edit-log.field.appliedRevisionCount");
  },
  get revisionNumber() {
    return settingsEditLogText("settings-edit-log.field.revisionNumber");
  },
  get route() {
    return settingsEditLogText("settings-edit-log.field.route");
  },
  get note() {
    return settingsEditLogText("settings-edit-log.field.note");
  },
  get items() {
    return settingsEditLogText("settings-edit-log.field.items");
  },
  get lines() {
    return settingsEditLogText("settings-edit-log.field.items");
  },
  get lineItems() {
    return settingsEditLogText("settings-edit-log.field.items");
  },
  get affectedItems() {
    return settingsEditLogText("settings-edit-log.field.affectedItems");
  },
  get stockItemId() {
    return settingsEditLogText("settings-edit-log.field.stockItemId");
  },
  get stockItemName() {
    return settingsEditLogText("settings-edit-log.field.stockItemName");
  },
  get sourceLocationId() {
    return settingsEditLogText("settings-edit-log.field.sourceLocationId");
  },
  get sourceLocationName() {
    return settingsEditLogText("settings-edit-log.field.sourceLocation");
  },
  get originalQuantity() {
    return settingsEditLogText("settings-edit-log.field.originalQuantity");
  },
  get newQuantity() {
    return settingsEditLogText("settings-edit-log.field.newQuantity");
  },
  get delta() {
    return settingsEditLogText("settings-edit-log.field.delta");
  },
  get rate() {
    return settingsEditLogText("settings-edit-log.field.rate");
  },
  get compatibilityMode() {
    return settingsEditLogText("settings-edit-log.field.compatibilityMode");
  },
  get affectedRows() {
    return settingsEditLogText("settings-edit-log.field.affectedRows");
  },
  get updated() {
    return settingsEditLogText("settings-edit-log.field.updated");
  },
  get skipped() {
    return settingsEditLogText("settings-edit-log.field.skipped");
  },
  get scope() {
    return settingsEditLogText("settings-edit-log.field.scope");
  },
  get mode() {
    return settingsEditLogText("settings-edit-log.field.mode");
  },
  get operation() {
    return settingsEditLogText("settings-edit-log.field.operation");
  },
  get delivery() {
    return settingsEditLogText("settings-edit-log.field.delivery");
  },
  get reason() {
    return settingsEditLogText("settings-edit-log.field.reason");
  },
  get reasonCode() {
    return settingsEditLogText("settings-edit-log.field.reasonCode");
  },
  get kind() {
    return settingsEditLogText("settings-edit-log.field.kind");
  },
  get action() {
    return settingsEditLogText("settings-edit-log.field.action");
  },
  get outcome() {
    return settingsEditLogText("settings-edit-log.field.outcome");
  },
  get eventKey() {
    return settingsEditLogText("settings-edit-log.field.eventKey");
  },
  get severity() {
    return settingsEditLogText("settings-edit-log.field.severity");
  },
  get ipAddress() {
    return settingsEditLogText("settings-edit-log.field.ipAddress");
  },
  get userAgent() {
    return settingsEditLogText("settings-edit-log.field.userAgent");
  },
  get targetType() {
    return settingsEditLogText("settings-edit-log.field.targetType");
  },
  get targetId() {
    return settingsEditLogText("settings-edit-log.field.targetId");
  },
  get actorUserId() {
    return settingsEditLogText("settings-edit-log.field.actorUserId");
  },
  get metadata() {
    return settingsEditLogText("settings-edit-log.field.metadata");
  },
};

export type AuditChangePair = { old?: unknown; new?: unknown };

/** The changes a log row recorded (none for a row without any: its own columns are not changes), or a bare change map. */
function recordedChanges(source: Record<string, unknown>): unknown {
  const isLogRow = "changes" in source || "tableName" in source;
  return source.changes ?? source.diff ?? (isLogRow ? null : source);
}

/**
 * Audit rows come from two historical formats:
 *  1. business mutations: { field: { old, new } }
 *  2. security events:     { field: value }
 * Normalize both so every screen can render actual values instead of blank rows.
 */
export function normalizeAuditChanges(source: unknown): Record<string, AuditChangePair> {
  const sourceRecord = (source && typeof source === "object" ? source : {}) as Record<string, unknown>;
  const raw = recordedChanges(sourceRecord) ?? {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};

  const normalized: Record<string, AuditChangePair> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (isChangePair(value)) {
      normalized[key] = value as AuditChangePair;
    } else {
      normalized[key] = { new: value };
    }
  }
  return normalized;
}

/** A business-mutation value already shaped as { old, new } (either side may be missing). */
function isChangePair(value: unknown): boolean {
  return Boolean(
    value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    (Object.prototype.hasOwnProperty.call(value, "old") || Object.prototype.hasOwnProperty.call(value, "new"))
  );
}

/** Security events are stored in their own table and/or with a SECURITY:* action. */
export function isSecurityAuditLog(log: Record<string, unknown> | null | undefined): boolean {
  return (
    log?.tableName === "security_events" ||
    String(log?.action || "")
      .toUpperCase()
      .startsWith("SECURITY:")
  );
}

export function changeValue(changes: Record<string, AuditChangePair>, key: string) {
  const pair = changes[key];
  if (!pair) return undefined;
  return pair.new !== undefined ? pair.new : pair.old;
}

export function securityParts(logOrAction: unknown): {
  category: string;
  check: string;
  outcome: string;
  changes: Record<string, AuditChangePair>;
} | null {
  const action = securityActionName(logOrAction);
  if (!action.toUpperCase().startsWith("SECURITY:")) return null;

  const changes = normalizeAuditChanges(typeof logOrAction === "string" ? {} : logOrAction);
  const pieces = action.split(":");
  return {
    category: String(changeValue(changes, "kind") ?? pieces[1] ?? "Security"),
    check: String(changeValue(changes, "action") ?? pieces.slice(2, -1).join(":") ?? "Check"),
    outcome: String(changeValue(changes, "outcome") ?? pieces[pieces.length - 1] ?? "Recorded"),
    changes,
  };
}

function securityActionName(logOrAction: unknown): string {
  return typeof logOrAction === "string"
    ? logOrAction
    : String(((logOrAction ?? {}) as Record<string, unknown>).action || "");
}

function securityOutcomeWord(outcomeLabel: string): string {
  const outcome = outcomeLabel.toLowerCase();
  if (outcome.includes("allow")) return "allowed";
  if (outcome.includes("deny") || outcome.includes("reject") || outcome.includes("block")) return "denied";
  return fieldLabel(outcomeLabel).toLowerCase();
}

/** Plain-language subjects for security checks, matched on "<category> <check>" (first match wins). */
const SECURITY_SUBJECTS: Array<[(combined: string) => boolean, SettingsEditLogMessageKey]> = [
  [(combined) => combined.includes("company") && combined.includes("context"), "settings-edit-log.security.company"],
  [(combined) => combined.includes("privileged"), "settings-edit-log.security.privileged"],
  [(combined) => combined.includes("sensitive") && combined.includes("input"), "settings-edit-log.security.sensitive"],
  [
    (combined) => combined.includes("protected") && (combined.includes("file") || combined.includes("asset")),
    "settings-edit-log.security.file",
  ],
  [(combined) => combined.includes("permission"), "settings-edit-log.security.permission"],
  [(combined) => combined.includes("session"), "settings-edit-log.security.session"],
];

export function securityActionSummary(logOrAction: unknown): string {
  const parsed = securityParts(logOrAction);
  if (!parsed) return settingsEditLogText("settings-edit-log.security.recorded");

  const combined = `${parsed.category} ${parsed.check}`.toLowerCase();
  const subjectKey = SECURITY_SUBJECTS.find(([matches]) => matches(combined))?.[1];
  const subject = subjectKey ? settingsEditLogText(subjectKey) : fieldLabel(parsed.check);
  const outcome = securityOutcomeWord(parsed.outcome);
  if (outcome === "allowed") return settingsEditLogText("settings-edit-log.securityAllowed", { subject });
  if (outcome === "denied") return settingsEditLogText("settings-edit-log.securityDenied", { subject });
  return settingsEditLogText("settings-edit-log.securityOutcome", { subject, outcome });
}
