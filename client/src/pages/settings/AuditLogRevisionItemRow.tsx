// Extracted from ./AuditLogDialogRevisionItemsTable.tsx: one item row of the revision items table.
import { fmtBusinessValue } from "./auditBusinessValueFormat";
import type { AuditItem } from "./AuditLogDialogRevisionItemsTable";
import { settingsEditLogText } from "@/i18n/catalog/settings-edit-log";

function fmtItemNumber(field: string, value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  return fmtBusinessValue(field, value);
}

/** Grid template shared by the header and every row; it widens when Rate and/or Total are shown. */
export function revisionItemsGridColumns(showRate: boolean, showTotal: boolean): string {
  return showRate && showTotal
    ? "grid-cols-[minmax(180px,1.4fr)_minmax(150px,1fr)_90px_90px_90px_90px_100px]"
    : showRate || showTotal
      ? "grid-cols-[minmax(200px,1.5fr)_minmax(170px,1fr)_95px_95px_95px_100px]"
      : "grid-cols-[minmax(220px,1.5fr)_minmax(180px,1fr)_100px_100px_100px]";
}

function revisionItemDelta(item: AuditItem, before: unknown, after: unknown): unknown {
  if (item.delta !== undefined) return item.delta;
  return Number.isFinite(Number(after)) && Number.isFinite(Number(before)) ? Number(after) - Number(before) : undefined;
}

export function describeRevisionItem(item: AuditItem, index: number) {
  const itemName = String(
    item.stockItemName ??
      item.itemName ??
      item.code ??
      settingsEditLogText("settings-edit-log.itemNumber", { number: index + 1 })
  );
  const before = item.originalQuantity;
  const after = item.newQuantity ?? item.quantity;
  return {
    key: `${item.stockItemId ?? item.code ?? itemName}-${item.sourceLocationId ?? "source"}-${index}`,
    itemName,
    sourceName: String(item.sourceLocationName ?? "—"),
    before,
    after,
    delta: revisionItemDelta(item, before, after),
    rate: item.rate ?? item.unitPrice,
  };
}

export function RevisionItemRow({
  item,
  view,
  gridColumns,
  showRate,
  showTotal,
}: {
  item: AuditItem;
  view: ReturnType<typeof describeRevisionItem>;
  gridColumns: string;
  showRate: boolean;
  showTotal: boolean;
}) {
  return (
    <div className={`grid min-w-[680px] ${gridColumns} gap-2 border-t px-3 py-2.5 text-xs items-start`}>
      <div className="min-w-0">
        <div className="font-medium wrap-break-word">{view.itemName}</div>
        {item.stockItemId !== undefined && (
          <div className="text-[11px] text-muted-foreground">ID {String(item.stockItemId)}</div>
        )}
      </div>
      <div className="min-w-0">
        <div className="wrap-break-word">{view.sourceName}</div>
        {item.sourceLocationId !== undefined && (
          <div className="text-[11px] text-muted-foreground">ID {String(item.sourceLocationId)}</div>
        )}
      </div>
      <span className="text-end tabular-nums">{fmtItemNumber("quantity", view.before)}</span>
      <span className="text-end tabular-nums font-medium">{fmtItemNumber("quantity", view.after)}</span>
      <span className="text-end tabular-nums">{fmtItemNumber("quantity", view.delta)}</span>
      {showRate && <span className="text-end tabular-nums">{fmtItemNumber("rate", view.rate)}</span>}
      {showTotal && <span className="text-end tabular-nums">{fmtItemNumber("totalAmount", item.totalAmount)}</span>}
    </div>
  );
}
