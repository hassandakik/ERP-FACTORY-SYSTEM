import type { DataTableColumn } from "@/components/ui/data-table";
import { formatNumber } from "@/lib/format";
import { posText } from "@/i18n/catalog/pos";
import { MasterPriceCell, SingleLocationPriceCell } from "./PriceListTableParts";
import type { PriceListRow } from "./types";
import type { PosPriceListModel } from "./usePosPriceListModel";

const DASH_WHEN_NONE = { maximumFractionDigits: 3, zero: "—", placeholder: "—" };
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
          className="font-medium text-start text-primary hover:underline cursor-pointer"
          data-testid={`link-price-history-${item.stockItemId}`}
          title={posText("pos.priceListTable.viewStockMovementHistory")}
        >
          {item.name}
        </button>
      ),
    },
    ...(model.showCostPrice ? costColumns(model.formatAmount) : []),
    ...(model.isAllMode ? allLocationColumns(model) : singleLocationColumns(model)),
  ];
}
