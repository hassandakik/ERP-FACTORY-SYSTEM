import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
// Row and footer pieces of the Combined Inventory group cards and item table.
import { Badge } from "@/components/ui/badge";
import type { DataTableColumnInput } from "@/components/ui/data-table";
import { ChevronRight, FolderOpen } from "lucide-react";
import { formatQuantity } from "@/lib/format";
import { activationProps } from "@/lib/keyboardActivation";
import type { CombinedRow, StockGroupSummary } from "./CombinedInventoryTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockotwCatalog, stockotwText } from "@/i18n/catalog/stockotw";

type Money = { costFieldsAllowed: boolean; formatAmount: (v: number) => string };

export function GroupCard({
  group: g,
  costFieldsAllowed,
  formatAmount,
  onSelectGroup,
}: Money & { group: StockGroupSummary; onSelectGroup: (id: number | null) => void }) {
  const { t, tNode } = useModuleTranslation(stockotwCatalog);
  return (
    <div
      className="bg-card border rounded-xl p-4 flex items-center gap-4 cursor-pointer hover-elevate"
      {...activationProps(() => onSelectGroup(g.stockGroupId))}
      data-testid={`row-group-${g.stockGroupId ?? "null"}`}
    >
      {/* Icon */}
      <div className="shrink-0 w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center">
        <FolderOpen className="h-5 w-5 text-primary" />
      </div>

      {/* Name + item count */}
      <div className="flex-1 min-w-0">
        <p className="font-semibold text-sm">{g.stockGroupName}</p>
        <p className="text-xs text-muted-foreground mt-0.5">
          {tNode("stockotw.items2", { count: Number(g.itemCount), itemCount: g.itemCount })}
        </p>
      </div>

      {/* Stats */}
      <div className="hidden sm:flex items-center gap-6 shrink-0">
        <div className="text-end">
          <p className="text-xs text-muted-foreground">OTW</p>
          {g.otwQty > 0 ? (
            <p className="text-sm font-mono font-semibold text-primary">{formatQuantity(g.otwQty, 0)}</p>
          ) : (
            <p className="text-sm font-mono text-muted-foreground">—</p>
          )}
        </div>
        <div className="text-end">
          <p className="text-xs text-muted-foreground">{t("stockotw.inHand")}</p>
          <p className="text-sm font-mono">{formatQuantity(g.inHandQty, 0)}</p>
        </div>
        <div className="text-end">
          <p className="text-xs text-muted-foreground">{uiLabel("total")}</p>
          <p className="text-sm font-mono font-semibold">{formatQuantity(g.totalQty, 0)}</p>
        </div>
        {costFieldsAllowed && (
          <div className="text-end hidden md:block">
            <p className="text-xs text-muted-foreground">{uiLabel("value")}</p>
            <p className="text-sm font-mono">{g.combinedValue > 0 ? formatAmount(g.combinedValue) : "—"}</p>
          </div>
        )}
      </div>

      {/* Mobile: show total qty only */}
      <div className="sm:hidden text-end shrink-0">
        <p className="text-xs text-muted-foreground">{uiLabel("total")}</p>
        <p className="text-sm font-mono font-semibold">{formatQuantity(g.totalQty, 0)}</p>
        <p className="text-[11px] font-mono text-muted-foreground" dir="ltr">
          {tNode("stockotw.inHand2", {
            value: g.otwQty > 0 ? `${t("stockotw.otw", { otwQty: formatQuantity(g.otwQty, 0) })} ` : "",
            inHandQty: formatQuantity(g.inHandQty, 0),
          })}
        </p>
      </div>

      <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0 rtl:-scale-x-100" />
    </div>
  );
}

/** Totals over every group the search shows; column rules do not change them. */
export function GroupsTotalsFooter({
  groups,
  costFieldsAllowed,
  formatAmount,
}: Money & { groups: StockGroupSummary[] }) {
  const { t, tNode } = useModuleTranslation(stockotwCatalog);
  return (
    <div className="bg-muted/40 rounded-xl px-4 py-3 flex items-center gap-4">
      <div className="flex-1">
        <span className="text-sm font-semibold">{tNode("stockotw.totalGroups", { count: groups.length })}</span>
      </div>
      <div className="hidden sm:flex items-center gap-6 shrink-0">
        <div className="text-end w-16">
          <p className="text-xs text-muted-foreground">OTW</p>
          <p className="text-sm font-mono font-semibold text-primary" data-testid="total-otw-qty">
            {formatQuantity(
              groups.reduce((s, g) => s + g.otwQty, 0),
              0
            )}
          </p>
        </div>
        <div className="text-end w-20">
          <p className="text-xs text-muted-foreground">{t("stockotw.inHand")}</p>
          <p className="text-sm font-mono font-semibold" data-testid="total-inhand-qty">
            {formatQuantity(
              groups.reduce((s, g) => s + g.inHandQty, 0),
              0
            )}
          </p>
        </div>
        <div className="text-end w-20">
          <p className="text-xs text-muted-foreground">{uiLabel("total")}</p>
          <p className="text-sm font-mono font-semibold" data-testid="total-combined-qty">
            {formatQuantity(
              groups.reduce((s, g) => s + g.totalQty, 0),
              0
            )}
          </p>
        </div>
        {costFieldsAllowed && (
          <div className="text-end hidden md:block w-28">
            <p className="text-xs text-muted-foreground">{uiLabel("value")}</p>
            <p className="text-sm font-mono font-semibold" data-testid="total-combined-value">
              {formatAmount(groups.reduce((s, g) => s + g.combinedValue, 0))}
            </p>
          </div>
        )}
      </div>
      <div className="w-4 shrink-0" />
    </div>
  );
}

const noFigure = () => <span className="text-muted-foreground">—</span>;

/** Desktop columns with the totals of every loaded item in the footer. */
export function itemDesktopColumns({
  count,
  totals,
  costFieldsAllowed,
  formatAmount,
}: Money & { count: number; totals: ItemTotals }): DataTableColumnInput<CombinedRow>[] {
  return [
    {
      id: "name",
      header: stockotwText("stockotw.itemName"),
      className: "font-medium",
      footer: stockotwText("stockotw.totalItems", { count: Number(count), count2: count }),
      cell: (row) => (
        <>
          {row.stockItemName}
          {row.stockGroupName && (
            <span className="ms-2">
              <Badge variant="outline" className="text-xs font-normal">
                {row.stockGroupName}
              </Badge>
            </span>
          )}
        </>
      ),
    },
    {
      id: "otw",
      header: stockotwText("stockotw.otwQty2"),
      numeric: true,
      className: "font-mono",
      footer: formatQuantity(totals.otwQty, 0),
      footerClassName: "font-mono text-primary",
      cell: (row) =>
        row.otwQty > 0 ? (
          <span className="text-primary font-semibold">{formatQuantity(row.otwQty, 0)}</span>
        ) : (
          noFigure()
        ),
    },
    {
      id: "inHand",
      header: stockotwText("stockotw.inHandQty"),
      numeric: true,
      className: "font-mono",
      footer: formatQuantity(totals.inHandQty, 0),
      footerClassName: "font-mono",
      cell: (row) => (row.inHandQty > 0 ? formatQuantity(row.inHandQty, 0) : noFigure()),
    },
    {
      id: "total",
      header: stockotwText("stockotw.totalQty"),
      numeric: true,
      className: "font-mono font-semibold",
      footer: formatQuantity(totals.totalQty, 0),
      footerClassName: "font-mono",
      cell: (row) => formatQuantity(row.totalQty, 0),
    },
    costFieldsAllowed && {
      id: "avgRate",
      header: stockotwText("stockotw.avgRate"),
      numeric: true,
      className: "font-mono text-muted-foreground",
      cell: (row) => (row.avgRate > 0 ? formatAmount(row.avgRate) : noFigure()),
    },
    costFieldsAllowed && {
      id: "totalValue",
      header: stockotwText("stockotw.totalValue"),
      numeric: true,
      className: "font-mono",
      footer: formatAmount(totals.combinedValue),
      footerClassName: "font-mono",
      cell: (row) => (row.combinedValue > 0 ? formatAmount(row.combinedValue) : noFigure()),
    },
  ];
}

export function ItemMobileCard({ row, costFieldsAllowed, formatAmount }: Money & { row: CombinedRow }) {
  const { t } = useModuleTranslation(stockotwCatalog);
  return (
    <div className="bg-card border rounded-xl p-4" data-testid={`row-combined-${row.stockItemId ?? row.stockItemName}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="font-medium text-sm">{row.stockItemName}</p>
          {row.stockGroupName && <p className="text-xs text-muted-foreground mt-0.5">{row.stockGroupName}</p>}
        </div>
        {costFieldsAllowed && (
          <p className="text-sm font-mono font-semibold shrink-0">
            {row.combinedValue > 0 ? formatAmount(row.combinedValue) : "—"}
          </p>
        )}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-xs">
        {row.otwQty > 0 && (
          <div>
            <span className="text-muted-foreground">OTW </span>
            <span className="font-mono font-semibold text-primary">{formatQuantity(row.otwQty, 0)}</span>
          </div>
        )}
        {row.inHandQty > 0 && (
          <div>
            <span className="text-muted-foreground">{t("stockotw.inHand")} </span>
            <span className="font-mono">{formatQuantity(row.inHandQty, 0)}</span>
          </div>
        )}
        <div>
          <span className="text-muted-foreground">{t("stockotw.total")} </span>
          <span className="font-mono font-semibold">{formatQuantity(row.totalQty, 0)}</span>
        </div>
        {costFieldsAllowed && row.avgRate > 0 && (
          <div>
            <span className="text-muted-foreground">{t("stockotw.avg")} </span>
            <span className="font-mono">{formatAmount(row.avgRate)}</span>
          </div>
        )}
      </div>
    </div>
  );
}

type ItemTotals = { otwQty: number; inHandQty: number; totalQty: number; combinedValue: number };

/** Totals over every item the search/group shows; column rules do not change them. */
export function ItemsMobileTotal({
  count,
  totals,
  costFieldsAllowed,
  formatAmount,
}: Money & { count: number; totals: ItemTotals }) {
  const { tNode } = useModuleTranslation(stockotwCatalog);
  return (
    <div className="bg-muted/40 rounded-xl px-4 py-3 flex justify-between items-center">
      <span className="text-sm font-semibold">{tNode("stockotw.totalItems2", { count })}</span>
      <div className="text-end">
        {costFieldsAllowed && <p className="text-sm font-mono font-semibold">{formatAmount(totals.combinedValue)}</p>}
        <p className="text-xs text-muted-foreground font-mono">
          {tNode("stockotw.units", { totalQty: formatQuantity(totals.totalQty, 0) })}
        </p>
      </div>
    </div>
  );
}
