import type { DataTableColumn } from "@/components/ui/data-table";
import { Badge } from "@/components/ui/badge";
import { avatarColor } from "@/lib/avatars";
import { formatNumber } from "@/lib/format";
import { posText } from "@/i18n/catalog/pos";
import { MasterPriceCell, SingleLocationPriceCell } from "./PriceListTableParts";
import type { PriceListRow } from "./types";
import type { PosPriceListModel } from "./usePosPriceListModel";

const DASH_WHEN_NONE = { maximumFractionDigits: 3, zero: "—", placeholder: "—" };
const PROFIT_TEXT = "text-success-soft-foreground";
const WIDE_SCREEN_ONLY = "hidden sm:table-cell";

/** An amount or quantity the price list only shows. */
function figure(
  id: string,
  header: string,
  testId: string,
  cell: (item: PriceListRow) => string,
  look: {
    headerClassName: string;
    className: string;
    phone?: "hidden";
    headerMenu?: DataTableColumn<PriceListRow>["headerMenu"];
  }
): DataTableColumn<PriceListRow> {
  return {
    id,
    header,
    cell,
    align: "end",
    cellProps: (item) => ({ "data-testid": `${testId}-${item.stockItemId}` }),
    ...look,
  };
}

/** What stock cost, with and without offloading; only for those allowed to see it. */
function costColumns(formatAmount: PosPriceListModel["formatAmount"]): DataTableColumn<PriceListRow>[] {
  const look = {
    headerClassName: `text-xs w-32 ${WIDE_SCREEN_ONLY}`,
    className: `text-sm tabular-nums text-muted-foreground ${WIDE_SCREEN_ONLY}`,
    phone: "hidden",
  } as const;
  const amount = (value: number) => (value > 0 ? formatAmount(value) : "—");
  return [
    figure(
      "cost",
      posText("pos.priceListTable.costPrice"),
      "text-cost",
      (item) => amount(parseFloat(item.costPrice || "0")),
      look
    ),
    figure(
      "offloading-cost",
      posText("pos.priceListTable.offloadingCost"),
      "text-offloading-cost",
      (item) => amount(parseFloat(item.costPrice ?? "0") + parseFloat(item.offloadingCost ?? "0")),
      look
    ),
  ];
}

/** All shops: one editable price per visible price group, then the total quantity. */
function allLocationColumns(model: PosPriceListModel): DataTableColumn<PriceListRow>[] {
  return [
    ...model.visibleMasters.map((master): DataTableColumn<PriceListRow> => ({
      id: `master-${master.id}`,
      header: master.name,
      headerClassName: "text-xs w-40",
      align: "end",
      cell: (item) => <MasterPriceCell model={model} item={item} master={master} />,
    })),
    figure(
      "total-quantity",
      posText("pos.priceListTable.totalQty"),
      "text-total-qty",
      (item) => formatNumber(item.totalQuantity ?? "0", DASH_WHEN_NONE),
      {
        headerMenu: model.columnHeaders.render("quantity", "desktop"),
        headerClassName: "text-xs w-32",
        className: "text-sm text-muted-foreground tabular-nums",
      }
    ),
  ];
}

/** One shop: what it sold for, how much was sold, its editable price and its stock. */
function singleLocationColumns(model: PosPriceListModel): DataTableColumn<PriceListRow>[] {
  const { formatAmount } = model;
  const sold = (value: PriceListRow["highestPriceSold"]) => (value == null ? "—" : formatAmount(Number(value)));
  const look = { headerClassName: "text-xs w-32", className: "text-sm tabular-nums" };
  return [
    figure(
      "highest-sold",
      posText("pos.priceListTable.highestPriceSold"),
      "text-highest-sold",
      (item) => sold(item.highestPriceSold),
      look
    ),
    figure(
      "lowest-sold",
      posText("pos.priceListTable.lowestPriceSold"),
      "text-lowest-sold",
      (item) => sold(item.lowestPriceSold),
      look
    ),
    figure(
      "quantity-sold",
      posText("pos.priceListTable.qtySold"),
      "text-qty-sold",
      (item) => formatNumber(item.qtySold ?? "0", DASH_WHEN_NONE),
      { ...look, headerClassName: "text-xs w-28" }
    ),
    {
      id: "selling-price",
      header: posText("pos.priceListTable.sellingPrice"),
      headerClassName: "text-xs w-48",
      align: "end",
      cell: (item) => <SingleLocationPriceCell model={model} item={item} />,
    },
    figure(
      "quantity",
      posText("pos.priceListTable.totalQty"),
      "text-qty",
      (item) => formatNumber(item.quantity, DASH_WHEN_NONE),
      {
        headerMenu: model.columnHeaders.render("quantity", "desktop"),
        headerClassName: `text-xs w-28 ${WIDE_SCREEN_ONLY}`,
        className: `text-sm text-muted-foreground tabular-nums ${WIDE_SCREEN_ONLY}`,
        phone: "hidden",
      }
    ),
  ];
}

const GROUP_COLUMN: DataTableColumn<PriceListRow> = {
  id: "group",
  get header() {
    return posText("pos.group");
  },
  headerClassName: "text-xs",
  cell: (item) =>
    item.stockGroupName && (
      <Badge variant="outline" className={`text-xs ${avatarColor(item.stockGroupName)}`}>
        {item.stockGroupName}
      </Badge>
    ),
};

/** What one bale earns at this price, after its cost and offloading. Blank without both figures. */
function profitColumn(
  model: PosPriceListModel,
  header: string,
  priceOf: (item: PriceListRow) => string | null | undefined
): DataTableColumn<PriceListRow> {
  const profit = (item: PriceListRow) => {
    const price = Number(priceOf(item) ?? 0);
    const cost = Number(item.costPrice ?? 0);
    return price > 0 && cost > 0 ? price - cost - Number(item.offloadingCost ?? 0) : null;
  };
  return {
    id: "profit",
    header,
    headerClassName: `text-xs w-32 ${WIDE_SCREEN_ONLY}`,
    className: `text-sm font-semibold tabular-nums ${WIDE_SCREEN_ONLY}`,
    align: "end",
    phone: "hidden",
    cellProps: (item) => ({ "data-testid": `text-profit-${item.stockItemId}` }),
    cell: (item) => {
      const value = profit(item);
      if (value === null) return "—";
      return <span className={value < 0 ? "text-destructive" : PROFIT_TEXT}>{model.formatAmount(value)}</span>;
    },
  };
}

/** Profit is a cost figure, so it follows the cost columns' permission. */
function profitColumns(model: PosPriceListModel): DataTableColumn<PriceListRow>[] {
  if (!model.showCostPrice) return [];
  if (!model.isAllMode) return [profitColumn(model, posText("pos.profitPerBale"), (item) => item.sellingPrice)];
  return model.visibleMasters
    .slice(0, 1)
    .map((master) =>
      profitColumn(model, posText("pos.profitAt", { name: master.name }), (item) =>
        model.masterPriceFor(item, master.id)
      )
    );
}

export function priceListColumns(
  model: PosPriceListModel,
  openItemHistory: (stockItemId: number, stockItemName: string) => void
): DataTableColumn<PriceListRow>[] {
  return [
    {
      id: "item",
      header: posText("pos.priceListTable.itemName"),
      headerMenu: model.columnHeaders.render("item", "desktop"),
      headerClassName: "text-xs",
      phone: "title",
      cell: (item) => (
        <button
          type="button"
          onClick={() => openItemHistory(item.stockItemId, item.name)}
          className="cursor-pointer text-start font-semibold hover:underline"
          data-testid={`link-price-history-${item.stockItemId}`}
          title={posText("pos.priceListTable.viewStockMovementHistory")}
        >
          {item.name}
          <span className="block text-xs font-normal text-muted-foreground">{item.code}</span>
        </button>
      ),
    },
    GROUP_COLUMN,
    ...(model.showCostPrice ? costColumns(model.formatAmount) : []),
    ...(model.isAllMode ? allLocationColumns(model) : singleLocationColumns(model)),
    ...profitColumns(model),
  ];
}
