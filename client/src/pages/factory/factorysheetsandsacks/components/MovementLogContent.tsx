import { formatDate } from "@/lib/format";
// Extracted from ./MovementLog.tsx
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ArrowDownCircle, ArrowUpCircle } from "lucide-react";
import { fmtDateTime } from "../utils";
import { formatUsd } from "@/lib/moneyDisplay";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { useMovementLogState } from "./useMovementLogState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog, factoryStockText } from "@/i18n/catalog/factory-stock";

export const usd = (value: string | number) => formatUsd(parseFloat(String(value) || "0"), 2);

type LogState = ReturnType<typeof useMovementLogState>;
type MovementEntry = LogState["byDay"][number][1][number];
type DayTotals = ReturnType<LogState["dayTotal"]>;

const rowTone = (action: MovementEntry["action"]) =>
  action === "IN"
    ? "bg-green-50/40 dark:bg-green-950/10"
    : action === "OUT"
      ? "bg-red-50/40 dark:bg-red-950/10"
      : "bg-blue-50/30 dark:bg-blue-950/10";

const itemTypeTone = (itemType: MovementEntry["itemType"]) =>
  itemType === "Sheet"
    ? "bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400"
    : itemType === "Sack"
      ? "bg-warning-soft text-warning-soft-foreground"
      : "bg-muted text-muted-foreground";

const actionTone = (action: MovementEntry["action"]) =>
  action === "IN"
    ? "bg-success-soft text-success-soft-foreground border-success-soft-border"
    : action === "OUT"
      ? "bg-destructive-soft text-destructive-soft-foreground border-destructive-soft-border"
      : "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-400 border-blue-200";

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
          className={`font-semibold ${dt.net >= 0 ? "text-blue-600 dark:text-blue-400" : "text-warning-soft-foreground"}`}
        >
          {tNode("factory-stock.netPcs", { value: dt.net >= 0 ? "+" : "", net: dt.net.toLocaleString() })}
        </span>
      </div>
    </div>
  );
}

function MovementEntryRow({ e }: { e: MovementEntry }) {
  const formatDisplayUsd = useDisplayUsdFormatter();
  return (
    <TableRow className={rowTone(e.action)}>
      <TableCell className="text-xs text-muted-foreground font-mono">
        {fmtDateTime(e.createdAt).split(",")[1]?.trim() ?? ""}
      </TableCell>
      <TableCell className="text-sm font-medium">{e.itemName}</TableCell>
      <TableCell>
        <Badge variant="secondary" className={`text-[11px] ${itemTypeTone(e.itemType)}`}>
          {e.itemType}
        </Badge>
      </TableCell>
      <TableCell>
        <Badge className={`text-[11px] font-bold ${actionTone(e.action)}`} variant="outline">
          {actionLabel(e.action)}
        </Badge>
      </TableCell>
      <TableCell className="text-end font-mono text-sm">{e.packs != null ? e.packs.toLocaleString() : "—"}</TableCell>
      <TableCell className="text-end font-mono text-sm font-semibold">{e.pieces.toLocaleString()}</TableCell>
      <TableCell className="text-end font-mono text-sm text-muted-foreground">
        {formatDisplayUsd(e.unitPrice, 2)}
      </TableCell>
      <TableCell className="text-end font-mono text-sm font-medium">{formatDisplayUsd(e.totalValue, 2)}</TableCell>
      <TableCell className="text-xs text-muted-foreground max-w-[160px] truncate">{e.notes || "—"}</TableCell>
    </TableRow>
  );
}

/* Day totals footer */
function MovementDayFooter({ dt }: { dt: DayTotals }) {
  const { t, tNode } = useModuleTranslation(factoryStockCatalog);
  return (
    <tr className="border-t bg-muted/20 text-xs font-semibold">
      <td colSpan={5} className="px-4 py-1.5 text-muted-foreground">
        {t("factory-stock.dayTotal")}
      </td>
      <td colSpan={4} className="px-4 py-1.5 text-end font-mono">
        {dt.inPcs > 0 && <span className="text-success-soft-foreground me-3">+{dt.inPcs.toLocaleString()}</span>}
        {dt.outPcs > 0 && <span className="text-destructive-soft-foreground me-3">−{dt.outPcs.toLocaleString()}</span>}
        <span className={dt.net >= 0 ? "text-blue-600 dark:text-blue-400" : "text-warning-soft-foreground"}>
          {tNode("factory-stock.netPcs2", { value: dt.net >= 0 ? "+" : "", net: dt.net.toLocaleString() })}
        </span>
      </td>
    </tr>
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
  const dt = dayTotal(entries);
  return (
    <div className="rounded-xl border overflow-hidden">
      {/* Day header */}
      <MovementDayHeader day={day} dt={dt} />
      {/* Entries table */}
      <div className="overflow-x-auto">
        <Table mobileLayout="cards">
          <TableHeader>
            <TableRow className="bg-muted/20">
              <TableHead className="w-36 text-xs">{t("factory-stock.time")}</TableHead>
              <TableHead className="text-xs">{t("factory-stock.item")}</TableHead>
              <TableHead className="text-xs">{t("factory-stock.type")}</TableHead>
              <TableHead className="text-xs w-20">{t("factory-stock.action")}</TableHead>
              <TableHead className="text-end text-xs">{t("factory-stock.packs")}</TableHead>
              <TableHead className="text-end text-xs">{t("factory-stock.pcs")}</TableHead>
              <TableHead className="text-end text-xs">{t("factory-stock.unitPrice")}</TableHead>
              <TableHead className="text-end text-xs">{t("factory-stock.value")}</TableHead>
              <TableHead className="text-xs">{t("factory-stock.notes")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {entries.map((e) => (
              <MovementEntryRow key={e.id} e={e} />
            ))}
          </TableBody>
          {/* Day totals footer */}
          <tfoot>
            <MovementDayFooter dt={dayTotal(entries)} />
          </tfoot>
        </Table>
      </div>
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
