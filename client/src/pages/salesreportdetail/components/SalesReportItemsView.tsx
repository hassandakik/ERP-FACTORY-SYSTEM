/**
 * Item-grouped view of the Sales Report Detail page: expandable item rows,
 * per-location sub-rows, and the individual sale records beneath.
 *
 * Purely presentational — grouping, colors, and P/L filtering live in
 * useSalesReportDetailModel. The mobile rendering stays in
 * SalesReportItemMobileView.
 */
import { Badge } from "@/components/ui/badge";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { usePartnerTexts } from "@/hooks/usePartnerName";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { salesReportCatalog, salesReportText } from "@/i18n/catalog/sales-report";
import { formatNumber } from "@/lib/format";
import type { ItemGroup, LocationSummary, SalesReportItem } from "../types";
import { formatNumericValue } from "../utils";
import type { SalesReportItemsViewProps } from "./SalesReportItemsViewTypes";
import {
  expandColumn,
  groupFigures,
  profitFigure,
  saleFigureColumns,
  type SaleFigureRow,
  type SaleFigures,
} from "./saleFigureColumns";

type LocationLook = Pick<SalesReportItemsViewProps, "locationColorMap" | "multipleLocations">;

type ItemRow = SaleFigureRow &
  (
    | { kind: "item"; key: string; open: boolean; group: ItemGroup }
    | { kind: "location"; key: string; open: boolean; location: LocationSummary }
    | { kind: "sale"; key: string; item: SalesReportItem }
  );

function saleFigures(item: SalesReportItem, formatAmount: SalesReportItemsViewProps["formatAmount"]): SaleFigures {
  const quantity = parseFloat(item.quantity) || 0;
  const costProfit = parseFloat(item.costProfit) || 0;
  const perBale = (profit: number) =>
    profitFigure(quantity > 0 ? formatAmount(Math.abs(profit) / quantity) : "—", profit);
  return {
    qty: { text: formatNumericValue(item.quantity) },
    costPrice: { text: formatAmount(item.costPrice) },
    pricePerBale: { text: formatAmount(item.actualSellingPrice) },
    costProfitBale: perBale(costProfit),
    hassanPrice: { text: formatAmount(item.configuredSellingPrice) },
    hassanProfitBale: perBale(item.configuredProfit),
    hassanProfitTotal: profitFigure(formatAmount(Math.abs(item.configuredProfit)), item.configuredProfit),
    costProfitTotal: profitFigure(formatAmount(Math.abs(costProfit)), costProfit),
  };
}

/** Every line on show: items, the locations of open items, and the sales of open locations. */
function visibleRows({
  itemGroups,
  expandedItems,
  expandedLocations,
  formatAmount,
}: Pick<SalesReportItemsViewProps, "itemGroups" | "expandedItems" | "expandedLocations" | "formatAmount">): ItemRow[] {
  const locationRows = (itemKey: string, location: LocationSummary): ItemRow[] => {
    const key = `${itemKey}-${location.locationKey}`;
    const open = expandedLocations.has(key);
    const figures = groupFigures(location, formatNumber(location.totalQty), formatAmount);
    return [
      { kind: "location", key, open, location, padding: "py-1.5", figures },
      ...(open ? location.items : []).map((item): ItemRow => ({
        kind: "sale",
        key: String(item.id),
        item,
        padding: "py-1",
        figures: saleFigures(item, formatAmount),
      })),
    ];
  };
  return itemGroups.flatMap((group): ItemRow[] => {
    const key = String(group.stockItemId);
    const open = expandedItems.has(key);
    const figures = groupFigures(group, formatNumber(group.totalQty), formatAmount);
    return [
      { kind: "item", key, open, group, padding: "py-2", figures },
      ...(open ? group.locationBreakdown.flatMap((location) => locationRows(key, location)) : []),
    ];
  });
}

const ROW_LOOK = {
  item: { testId: "row-item", className: "bg-muted/30 hover-elevate font-medium" },
  location: { testId: "row-loc", className: "hover-elevate text-sm" },
  sale: { testId: "row-detail", className: "text-xs bg-muted/10 cursor-default" },
} as const;

const NAME_INDENT = { item: "", location: "ps-4", sale: "ps-10 text-muted-foreground" } as const;

export function SalesReportItemsView(props: SalesReportItemsViewProps) {
  const { itemGroups, toggleItem, toggleLocation, col, plFilter, formatAmount } = props;
  const { t, tNode, partner } = usePartnerTexts(salesReportCatalog);
  const columns: DataTableColumn<ItemRow>[] = [
    expandColumn({
      isOpen: (row) => (row.kind === "sale" ? undefined : row.open),
      className: (row) => (row.kind === "item" ? "pe-0" : row.kind === "location" ? "pe-0 ps-8" : ""),
      iconClassName: (row) => (row.kind === "location" ? "h-3.5 w-3.5" : "h-4 w-4"),
    }),
    {
      id: "name",
      header: t("sales-report.itemLocation"),
      className: (row) => `${row.padding} ${NAME_INDENT[row.kind]}`,
      cell: (row) => <RowName row={row} {...props} />,
      footer: tNode("sales-report.totalItems", {
        count: itemGroups.length,
        filterSaleLines: filterSaleLines(plFilter),
      }),
    },
    ...saleFigureColumns<ItemRow>(col, groupFigures(props, formatNumber(props.totalQty), formatAmount), {
      qty: salesReportText("sales-report.qty"),
      costPrice: salesReportText("sales-report.costPrice"),
      partner,
    }),
  ];
  return (
    <div className="hidden md:block">
      <DataTable
        columns={columns}
        rows={visibleRows(props)}
        rowKey={(row) => `${row.kind}-${row.key}`}
        rowProps={(row) => ({
          "data-testid": `${ROW_LOOK[row.kind].testId}-${row.key}`,
          className: ROW_LOOK[row.kind].className,
          tabIndex: row.kind === "sale" ? -1 : 0,
        })}
        onRowClick={(row) => {
          if (row.kind === "item") toggleItem(row.key);
          if (row.kind === "location") toggleLocation(row.key);
        }}
        emptyMessage=""
        footerWhenEmpty
        stickyFooter
      />
    </div>
  );
}

function RowName({ row, ...look }: { row: ItemRow } & LocationLook) {
  if (row.kind === "item") return <ItemName group={row.group} {...look} />;
  if (row.kind === "location") return <LocationName location={row.location} {...look} />;
  return (
    <div className="flex items-center gap-2">
      <span className="font-mono text-foreground/80">{row.item.voucherNumber}</span>
      <span className="text-muted-foreground/60">{row.item.voucherDate?.slice(0, 10)}</span>
    </div>
  );
}

function ItemName({ group, locationColorMap, multipleLocations }: { group: ItemGroup } & LocationLook) {
  const { tNode } = useModuleTranslation(salesReportCatalog);
  const count = group.locationBreakdown.length;
  return (
    <div className="flex items-center gap-2 flex-wrap">
      <span>{group.stockItemName}</span>
      {multipleLocations && count > 1 ? (
        <div className="flex items-center gap-1">
          {group.locationBreakdown.map((location) => {
            const color = locationColorMap.get(location.locationKey);
            return color ? (
              <span
                key={location.locationKey}
                title={location.locationName}
                className={`inline-block h-2 w-2 rounded-full ${color.dot}`}
              />
            ) : null;
          })}
          <span className="text-xs text-muted-foreground">{tNode("sales-report.locs", { count })}</span>
        </div>
      ) : (
        <Badge variant="secondary" className="text-xs font-normal">
          {tNode("sales-report.locs2", { count })}
        </Badge>
      )}
    </div>
  );
}

function LocationName({ location, locationColorMap, multipleLocations }: { location: LocationSummary } & LocationLook) {
  const { tNode } = useModuleTranslation(salesReportCatalog);
  const color = multipleLocations ? locationColorMap.get(location.locationKey) : undefined;
  const sales = tNode("sales-report.sales2", { count: location.items.length });
  return (
    <div className="flex items-center gap-2">
      {color && <span className={`inline-block h-2 w-2 rounded-full shrink-0 ${color.dot}`} />}
      <span className={color?.text ?? "text-muted-foreground"}>{location.locationName}</span>
      {multipleLocations ? (
        <span className={`inline-flex items-center px-1.5 py-0.5 rounded-sm text-xs font-normal ${color?.badge ?? ""}`}>
          {sales}
        </span>
      ) : (
        <Badge variant="outline" className="text-xs font-normal">
          {sales}
        </Badge>
      )}
    </div>
  );
}

function filterSaleLines(plFilter: "all" | "gain" | "loss") {
  return plFilter !== "all" ? `, ${plFilter === "gain" ? "gaining" : "losing"} only` : "";
}
