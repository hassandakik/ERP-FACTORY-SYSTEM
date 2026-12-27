import { formatDateTime } from "@/lib/format";
import { renderEntries, renderItemChanges, eventTitle, readEntrySnapshots } from "./auditEventDetails";
import type { AuditItem } from "./AuditLogDialogRevisionItemsTable";
import type { AuditChangePair } from "./normalizeAuditChanges";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import {
  actionBadgeVariant,
  actionLabel,
  BUSINESS_FIELD_LABELS,
  fieldLabel,
  fmtBusinessValue,
  getRecordLabel,
  isItemDiffKey,
  normalizeAuditChanges,
  tableShortName,
} from "./AuditLogUtils";
import {
  StructuredValue,
  compareEntries,
  getHeaderSentence,
  type AuditEntry,
  type AuditJson,
} from "./AuditLogDialogRevisionItemsTable";
import { asAuditItems, isChangePair } from "./AuditLogDialogParts";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsEditLogCatalog } from "@/i18n/catalog/settings-edit-log";

function valuesEqual(a: AuditJson, b: AuditJson): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

type ChangePairLike = { old?: unknown; new?: unknown };

/** Value before and after the change. */
function ChangedValuePair({ field, pair }: { field: string; pair: ChangePairLike }) {
  const { t } = useModuleTranslation(settingsEditLogCatalog);
  return (
    <div className="space-y-2 min-w-0">
      <div className="grid grid-cols-[52px_minmax(0,1fr)] gap-2 min-w-0">
        <span className="text-[11px] uppercase tracking-wide text-muted-foreground pt-0.5">
          {t("settings-edit-log.before")}
        </span>
        <div className="text-destructive min-w-0">
          <StructuredValue field={field} value={pair.old} />
        </div>
      </div>
      <div className="grid grid-cols-[52px_minmax(0,1fr)] gap-2 min-w-0">
        <span className="text-[11px] uppercase tracking-wide text-muted-foreground pt-0.5">
          {t("settings-edit-log.after")}
        </span>
        <div className="font-medium text-success-soft-foreground min-w-0">
          <StructuredValue field={field} value={pair.new} />
        </div>
      </div>
    </div>
  );
}

export function AuditLogDialog({ log, onClose }: { log: Record<string, unknown>; onClose: () => void }) {
  const { t } = useModuleTranslation(settingsEditLogCatalog);
  const changes = normalizeAuditChanges(log);
  const actionKey = String(log.action ?? "").toLowerCase();
  const isDelete = actionKey === "delete";
  const isCreate = actionKey === "create";
  const isSecurity = log.tableName === "security_events" || actionKey.startsWith("security:");

  const entriesChange = changes.entries;
  const structuredItemKey = ["items", "lines", "lineItems", "affectedItems"].find((key) => changes[key]);
  const itemsChange = structuredItemKey ? changes[structuredItemKey] : undefined;
  const scalarChanges = Object.fromEntries(
    Object.entries(changes).filter(
      ([key]) => key !== "entries" && !["items", "lines", "lineItems", "affectedItems"].includes(key)
    )
  );
  const { oldEntries, newEntries } = readEntrySnapshots(entriesChange);
  const oldItems = asAuditItems(itemsChange?.old);
  const newItems = asAuditItems(itemsChange?.new);
  const hasItems = oldItems.length > 0 || newItems.length > 0;
  const { itemSnapshotsChanged, hasEntries, entryDiff, voucherType } = compareItemSnapshots(
    oldItems,
    newItems,
    oldEntries,
    newEntries,
    changes
  );

  const fieldPriority = [
    "status",
    "date",
    "amount",
    "totalAmount",
    "customer",
    "supplier",
    "location",
    "kind",
    "action",
    "outcome",
    "severity",
    "reason",
    "reasonCode",
    "targetType",
    "targetId",
    "metadata",
    "eventKey",
  ];

  const readableFields = Object.entries(scalarChanges).sort(([a], [b]) => {
    const ai = fieldPriority.indexOf(a);
    const bi = fieldPriority.indexOf(b);
    if (ai === -1 && bi === -1) return a.localeCompare(b);
    if (ai === -1) return 1;
    if (bi === -1) return -1;
    return ai - bi;
  });
  const renderRow = (field: string, rawPair: AuditJson) => {
    if (isItemDiffKey(field)) {
      const isAdded = field.startsWith("item_added_");
      const isRemoved = field.startsWith("item_removed_");
      const pair: ChangePairLike = isChangePair(rawPair) ? (rawPair as ChangePairLike) : { new: rawPair };
      const text = pair.new ?? pair.old ?? "";
      if (!text) return null;
      const renderField = () => (
        <div key={field} className="flex gap-2 text-sm py-2 items-start min-w-0">
          <span
            className={`font-bold shrink-0 select-none ${
              isAdded ? "text-success-soft-foreground" : isRemoved ? "text-destructive" : "text-muted-foreground"
            }`}
          >
            {isAdded ? "+" : isRemoved ? "−" : "~"}
          </span>
          <span
            className={`wrap-break-word whitespace-pre-wrap min-w-0 ${
              isAdded ? "text-success-soft-foreground" : isRemoved ? "text-destructive/90" : ""
            }`}
          >
            {String(text)}
          </span>
        </div>
      );
      return renderField();
    }

    const pair: ChangePairLike = isChangePair(rawPair) ? (rawPair as ChangePairLike) : { new: rawPair };
    const hasOld = pair.old !== undefined;
    const hasNew = pair.new !== undefined;
    const hasActualChange = hasOld && hasNew && !valuesEqual(pair.old, pair.new);
    const label = BUSINESS_FIELD_LABELS[field] || fieldLabel(field);

    return (
      <div
        key={field}
        className="grid grid-cols-[minmax(120px,180px)_minmax(0,1fr)] gap-3 text-sm py-2.5 items-start min-w-0 max-sm:grid-cols-1 max-sm:gap-1"
      >
        <span className="text-muted-foreground wrap-break-word">{label}</span>
        <div className="min-w-0">
          {hasActualChange ? (
            <ChangedValuePair field={field} pair={pair} />
          ) : (
            <div className="font-medium min-w-0">
              <StructuredValue field={field} value={hasNew ? pair.new : pair.old} />
            </div>
          )}
        </div>
      </div>
    );
  };

  const renderedRows = readableFields.map(([field, vals]) => renderRow(field, vals)).filter(Boolean);
  const hasBeforeAfter =
    itemSnapshotsChanged ||
    readableFields.some(([, pair]) => {
      const normalized = isChangePair(pair) ? pair : { new: pair };
      return (
        normalized.old !== undefined && normalized.new !== undefined && !valuesEqual(normalized.old, normalized.new)
      );
    });

  const renderEventTitle = () => (
    <div className="space-y-1.5 min-w-0">
      <p className="text-sm font-semibold">{eventTitle(isSecurity, isDelete, isCreate, hasBeforeAfter)}</p>
      {renderedRows.length > 0 && <div className="rounded-md border px-3 divide-y min-w-0">{renderedRows}</div>}
      {renderItemChanges(hasItems, itemSnapshotsChanged, oldItems, newItems)}
      {renderedRows.length === 0 && !hasItems && (
        <p className="text-sm text-muted-foreground">{t("settings-edit-log.noAdditionalDetailsWere")}</p>
      )}
    </div>
  );
  const renderBadge = () => (
    <Badge
      variant={actionBadgeVariant(String(log.action ?? ""))}
      className="text-xs max-w-full whitespace-normal wrap-break-word leading-snug"
    >
      {actionLabel(String(log.action ?? ""))}
    </Badge>
  );
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="max-w-3xl max-h-[88vh] overflow-y-auto overflow-x-hidden">
        <DialogHeader>
          <DialogTitle className="text-base font-medium leading-snug pe-6 wrap-break-word">
            {getHeaderSentence(log)}
          </DialogTitle>
        </DialogHeader>
        <div className="grid grid-cols-[minmax(110px,160px)_minmax(0,1fr)] gap-x-6 gap-y-2 text-sm rounded-md border p-3 bg-muted/30 min-w-0 max-sm:grid-cols-[minmax(0,6.5rem)_minmax(0,1fr)] max-sm:gap-x-3">
          <span className="text-muted-foreground">{t("settings-edit-log.user")}</span>
          <span className="font-medium wrap-break-word">{String(log.username ?? t("settings-edit-log.unknown"))}</span>
          <span className="text-muted-foreground">{t("settings-edit-log.dateTime")}</span>
          <span>{formatDateTime(String(log.createdAt ?? ""), { placeholder: "—" })}</span>
          <span className="text-muted-foreground">{t("settings-edit-log.company")}</span>
          <span className="font-medium wrap-break-word">
            {String(log.companyName ?? "") ||
              (log.companyId
                ? t("settings-edit-log.company2", { companyId: String(String(log.companyId)) })
                : t("settings-edit-log.unknownCompany"))}
            {log.companyCode ? ` (${String(log.companyCode)})` : ""}
          </span>
          <span className="text-muted-foreground">{t("settings-edit-log.action")}</span>
          <div className="min-w-0">{renderBadge()}</div>
          <span className="text-muted-foreground">{t("settings-edit-log.module")}</span>
          <span className="wrap-break-word">{tableShortName(String(log.tableName ?? ""))}</span>
          <span className="text-muted-foreground">{t("settings-edit-log.record")}</span>
          <span className="wrap-break-word whitespace-pre-wrap">{getRecordLabel(log)}</span>
          {voucherType && (
            <>
              <span className="text-muted-foreground">{t("settings-edit-log.type")}</span>
              <span>{fmtBusinessValue("voucherType", voucherType)}</span>
            </>
          )}
        </div>
        {renderEventTitle()}

        {hasEntries && (
          <div className="space-y-3 min-w-0">
            <p className="text-sm font-semibold">{t("settings-edit-log.accountingDetails")}</p>
            {renderEntries(hasBeforeAfter, entryDiff, newEntries, isDelete, oldEntries)}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function compareItemSnapshots(
  oldItems: AuditItem[],
  newItems: AuditItem[],
  oldEntries: AuditEntry[],
  newEntries: AuditEntry[],
  changes: Record<string, AuditChangePair>
) {
  const itemSnapshotsChanged = oldItems.length > 0 && newItems.length > 0 && !valuesEqual(oldItems, newItems);
  const hasEntries = oldEntries.length > 0 || newEntries.length > 0;
  const entryDiff = compareEntries(oldEntries, newEntries);

  const voucherTypeRaw =
    changes.voucherType?.new ?? changes.voucherType?.old ?? changes.type?.new ?? changes.type?.old ?? "";
  const voucherType = typeof voucherTypeRaw === "string" ? voucherTypeRaw : String(voucherTypeRaw ?? "");
  return { itemSnapshotsChanged, hasEntries, entryDiff, voucherType };
}
