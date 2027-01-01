import { formatDate } from "@/lib/format";
// Extracted from ./MovementLog.tsx
import { Badge } from "@/components/ui/badge";
import { ArrowDownCircle, ArrowUpCircle } from "lucide-react";
import { fmtDateTime } from "../utils";
import { formatUsd } from "@/lib/moneyDisplay";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { useMovementLogState } from "./useMovementLogState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog, factoryStockText } from "@/i18n/catalog/factory-stock";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";

export const usd = (value: string | number) => formatUsd(parseFloat(String(value) || "0"), 2);

type LogState = ReturnType<typeof useMovementLogState>;
type MovementEntry = LogState["byDay"][number][1][number];
type DayTotals = ReturnType<LogState["dayTotal"]>;

const rowTone = (action: MovementEntry["action"]) =>
  action === "IN" ? "bg-success-soft/40" : action === "OUT" ? "bg-destructive-soft/40" : "bg-brand-soft/30";

const itemTypeTone = (itemType: MovementEntry["itemType"]) =>
  itemType === "Sheet"
    ? "bg-brand-soft text-brand-soft-foreground"
    : itemType === "Sack"
      ? "bg-warning-soft text-warning-soft-foreground"
      : "bg-muted text-muted-foreground";

const actionTone = (action: MovementEntry["action"]) =>
  action === "IN"
    ? "bg-success-soft text-success-soft-foreground border-success-soft-border"
    : action === "OUT"
      ? "bg-destructive-soft text-destructive-soft-foreground border-destructive-soft-border"
      : "bg-brand-soft text-brand-soft-foreground border-brand-soft-border";

const actionLabel = (action: MovementEntry["action"]) =>
  action === "IN"
    ? `↑ ${factoryStockText("factory-stock.in")}`
    : action === "OUT"
      ? `↓ ${factoryStockText("factory-stock.out")}`
      : `⟳ ${factoryStockText("factory-stock.adj")}`;

function MovementDayHeader({ day, dt }: { day: string; dt: DayTotals }) {
  const { tNode } = useModuleTranslation(factoryStockCatalog);
  return (
    <div className="flex items-center justify-between px-4 py-2.5 bg-muted/40 border-b">
      <span className="text-sm font-semibold">{formatDate(day + "T12:00:00")}</span>
      <div className="flex items-center gap-3 text-xs font-mono">
        {dt.inPcs > 0 && (
          <span className="text-success-soft-foreground flex items-center gap-1">
            <ArrowUpCircle className="h-3 w-3" />+{dt.inPcs.toLocaleString()}
          </span>
        )}
        {dt.outPcs > 0 && (
          <span className="text-destructive-soft-foreground flex items-center gap-1">
            <ArrowDownCircle className="h-3 w-3" />-{dt.outPcs.toLocaleString()}
          </span>
        )}
        <span
          className={`font-semibold ${dt.net >= 0 ? "text-brand-soft-foreground" : "text-warning-soft-foreground"}`}
        >
          {tNode("factory-stock.netPcs", { value: dt.net >= 0 ? "+" : "", net: dt.net.toLocaleString() })}
        </span>
      </div>
    </div>
  );
}

function entryColumns(t: typeof factoryStockText): DataTableColumn<MovementEntry>[] {
  return [
    {
      id: "time",
      header: t("factory-stock.time"),
      width: "9rem",
      className: "text-xs text-muted-foreground font-mono",
      cell: (e) => fmtDateTime(e.createdAt).split(",")[1]?.trim() ?? "",
      footer: t("factory-stock.dayTotal"),
      footerClassName: "text-xs text-muted-foreground",
    },
    {
      id: "item",
      header: t("factory-stock.item"),
      phone: "title",
      className: "text-sm font-medium",
      cell: (e) => e.itemName,
    },
    {
      id: "type",
      header: t("factory-stock.type"),
      cell: (e) => (
        <Badge variant="secondary" className={`text-[11px] ${itemTypeTone(e.itemType)}`}>
          {e.itemType}
        </Badge>
      ),
    },
    {
      id: "action",
      header: t("factory-stock.action"),
      width: "5rem",
      cell: (e) => (
        <Badge className={`text-[11px] font-bold ${actionTone(e.action)}`} variant="outline">
          {actionLabel(e.action)}
        </Badge>
      ),
    },
  ];
}

function amountColumns(
  t: typeof factoryStockText,
  dt: DayTotals,
  money: ReturnType<typeof useDisplayUsdFormatter>
): DataTableColumn<MovementEntry>[] {
  return [
    {
      id: "packs",
      header: t("factory-stock.packs"),
      numeric: true,
      className: "font-mono text-sm",
      cell: (e) => (e.packs != null ? e.packs.toLocaleString() : "—"),
    },
    {
      id: "pcs",
      header: t("factory-stock.pcs"),
      numeric: true,
      className: "font-mono text-sm font-semibold",
      cell: (e) => e.pieces.toLocaleString(),
      footer: <DayPieces dt={dt} />,
      footerClassName: "font-mono text-xs",
    },
    {
      id: "unitPrice",
      header: t("factory-stock.unitPrice"),
      numeric: true,
      className: "font-mono text-sm text-muted-foreground",
      cell: (e) => money(e.unitPrice, 2),
    },
    {
      id: "value",
      header: t("factory-stock.value"),
      numeric: true,
      className: "font-mono text-sm font-medium",
      cell: (e) => money(e.totalValue, 2),
    },
    {
      id: "notes",
      header: t("factory-stock.notes"),
      className: "text-xs text-muted-foreground max-w-[160px] truncate",
      cell: (e) => e.notes || "—",
    },
  ];
}

/** Pieces in, out and net of the day. */
function DayPieces({ dt }: { dt: DayTotals }) {
  const { tNode } = useModuleTranslation(factoryStockCatalog);
  return (
    <>
      {dt.inPcs > 0 && <span className="text-success-soft-foreground me-3">+{dt.inPcs.toLocaleString()}</span>}
      {dt.outPcs > 0 && <span className="text-destructive-soft-foreground me-3">−{dt.outPcs.toLocaleString()}</span>}
      <span className={dt.net >= 0 ? "text-brand-soft-foreground" : "text-warning-soft-foreground"}>
        {tNode("factory-stock.netPcs2", { value: dt.net >= 0 ? "+" : "", net: dt.net.toLocaleString() })}
      </span>
    </>
  );
}

function MovementLogDay({
  day,
  entries,
  dayTotal,
}: {
  day: string;
  entries: MovementEntry[];
  dayTotal: LogState["dayTotal"];
}) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  const formatDisplayUsd = useDisplayUsdFormatter();
  const dt = dayTotal(entries);
  return (
    <div className="rounded-xl border overflow-hidden">
      {/* Day header */}
      <MovementDayHeader day={day} dt={dt} />
      {/* Entries table */}
      <DataTable
        columns={[...entryColumns(t), ...amountColumns(t, dt, formatDisplayUsd)]}
        rows={entries}
        rowKey={(e) => e.id}
        rowProps={(e) => ({ className: rowTone(e.action) })}
        wrapperClassName="rounded-none border-0"
      />
    </div>
  );
}

export function MovementLogContent({
  byDay,
  dayTotal,
}: Pick<ReturnType<typeof useMovementLogState>, "byDay" | "dayTotal">) {
  return (
    <div className="space-y-4">
      {byDay.map(([day, entries]) => (
        <MovementLogDay key={day} day={day} entries={entries} dayTotal={dayTotal} />
      ))}
    </div>
  );
}
