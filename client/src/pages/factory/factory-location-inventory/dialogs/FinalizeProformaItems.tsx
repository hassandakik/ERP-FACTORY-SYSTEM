import type { ProformaSelection } from "@/pages/factory/factorylocationinventory/types";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { QTY_INPUT, PRICE_INPUT, ghostIcon } from "@/pages/factory/shared/proformaA11y";
import { NumericInput } from "@/components/ui/numeric-input";
import { Button } from "@/components/ui/button";
import { X } from "lucide-react";
import { type useFactoryLocationInventory } from "../../factorylocationinventory/FactoryLocationInventoryModel";
import { factoryStockText } from "@/i18n/catalog/factory-stock";

export type FactoryLocationInventoryModel = ReturnType<typeof useFactoryLocationInventory>;

export function FinalizeProformaItems({
  chosenItems,
  updateFinalizeQty,
  updateFinalizePrice,
  formatAmount,
  removeFromFinalize,
  totalSelectedBales,
  grandTotal,
}: Pick<
  FactoryLocationInventoryModel,
  | "updateFinalizeQty"
  | "updateFinalizePrice"
  | "formatAmount"
  | "removeFromFinalize"
  | "totalSelectedBales"
  | "grandTotal"
> & { chosenItems: FactoryLocationInventoryModel["selectedItems"] }) {
  return (
    <div className="rounded-md border overflow-hidden">
      <ArticleTable
        totalSelectedBales={totalSelectedBales}
        updateFinalizeQty={updateFinalizeQty}
        updateFinalizePrice={updateFinalizePrice}
        formatAmount={formatAmount}
        grandTotal={grandTotal}
        removeFromFinalize={removeFromFinalize}
        chosenItems={chosenItems}
      />
    </div>
  );
}

interface ArticleTableProps {
  totalSelectedBales: number;
  updateFinalizeQty: (productId: number, qty: string) => void;
  updateFinalizePrice: (productId: number, price: string) => void;
  formatAmount: (
    amount: string | number | null | undefined,
    currency?:
      | "USD"
      | "CFA"
      | "XOF"
      | "XAF"
      | "EUR"
      | "AUD"
      | "GBP"
      | "CNY"
      | "NGN"
      | "GHS"
      | "CDF"
      | "JPY"
      | "CAD"
      | "CHF"
      | "ZMW"
      | undefined
  ) => string;
  grandTotal: number;
  removeFromFinalize: (productId: number) => void;
  chosenItems: ProformaSelection[];
}

type ArticleColumns = DataTableColumn<ArticleTableProps["chosenItems"][number]>[];

function inputColumns({
  totalSelectedBales,
  updateFinalizeQty,
  updateFinalizePrice,
}: Pick<ArticleTableProps, "totalSelectedBales" | "updateFinalizeQty" | "updateFinalizePrice">): ArticleColumns {
  return [
    {
      id: "qty",
      footer: totalSelectedBales,
      header: factoryStockText("factory-stock.qty"),
      align: "end",
      width: "100px",
      cell: (item) => (
        <NumericInput
          value={item.selectedQty}
          onChange={(e) => updateFinalizeQty(item.productId, e.target.value)}
          className="w-[80px] text-end ms-auto"
          {...QTY_INPUT}
          data-testid={`input-finalize-qty-${item.productId}`}
        />
      ),
    },
    {
      id: "price",
      header: factoryStockText("factory-stock.priceBale2"),
      align: "end",
      width: "120px",
      cell: (item) => (
        <NumericInput
          value={item.pricePerBale}
          onChange={(e) => updateFinalizePrice(item.productId, e.target.value)}
          className="w-[100px] text-end ms-auto"
          {...PRICE_INPUT}
          data-testid={`input-finalize-price-${item.productId}`}
        />
      ),
    },
  ];
}

function articleColumns({
  totalSelectedBales,
  updateFinalizeQty,
  updateFinalizePrice,
  formatAmount,
  grandTotal,
  removeFromFinalize,
}: Omit<ArticleTableProps, "chosenItems">): ArticleColumns {
  return [
    {
      id: "article",
      header: factoryStockText("factory-stock.article"),
      className: "font-mono text-xs",
      cell: (item) => item.articleCode,
    },
    {
      id: "product",
      footer: factoryStockText("factory-stock.grandTotal"),
      header: factoryStockText("factory-stock.product"),
      className: "text-sm",
      cell: (item) => item.productName,
    },
    ...inputColumns({ totalSelectedBales, updateFinalizeQty, updateFinalizePrice }),
    {
      id: "total",
      footer: formatAmount(grandTotal),
      header: factoryStockText("factory-stock.total2"),
      numeric: true,
      width: "120px",
      className: "font-mono text-sm",
      cell: (item) => formatAmount(item.selectedQty * parseFloat(item.pricePerBale || "0")),
    },
    {
      id: "actions",
      header: <span className="sr-only">{factoryStockText("factory-stock.actions")}</span>,
      width: "40px",
      phone: "actions",
      cell: (item) => (
        <Button
          type="button"
          {...ghostIcon(factoryStockText("factory-stock.remove"))}
          onClick={() => removeFromFinalize(item.productId)}
          data-testid={`button-remove-finalize-${item.productId}`}
        >
          <X className="h-4 w-4" />
        </Button>
      ),
    },
  ];
}

function ArticleTable({
  totalSelectedBales,
  updateFinalizeQty,
  updateFinalizePrice,
  formatAmount,
  grandTotal,
  removeFromFinalize,
  chosenItems,
}: ArticleTableProps) {
  const columns = articleColumns({
    totalSelectedBales,
    updateFinalizeQty,
    updateFinalizePrice,
    formatAmount,
    grandTotal,
    removeFromFinalize,
  });
  return (
    <DataTable
      columns={columns}
      rows={chosenItems}
      rowKey={(item) => item.productId}
      rowProps={(item) => ({ "data-testid": `row-finalize-item-${item.productId}` })}
    />
  );
}
