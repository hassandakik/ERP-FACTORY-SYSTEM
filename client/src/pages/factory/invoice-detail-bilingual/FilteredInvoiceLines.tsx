import { DataTable, type DataTableColumnInput } from "@/components/ui/data-table";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { formatNumber } from "@/lib/format/numbers";
import type { OrderLine } from "../factoryinvoicedetail/types";
import type { FactoryInvoiceDetailPageModel, FactoryInvoiceView } from "./FactoryInvoiceDetailPageModel";

const number = (value: number, digits = 2) =>
  formatNumber(value, { minimumFractionDigits: 0, maximumFractionDigits: digits });

function invoiceLineRate(line: OrderLine): number {
  if (line.pricingMode !== "per_kg") return Number(line.pricePerBale || 0);
  const price = Number(line.totalPrice);
  const weight = Number(line.totalWeight);
  return price > 0 && weight > 0 ? price / weight : Number(line.pricePerKg || 0);
}

function invoiceColumns(
  m: FactoryInvoiceDetailPageModel,
  v: FactoryInvoiceView,
  money: ReturnType<typeof useDisplayUsdFormatter>
): DataTableColumnInput<OrderLine>[] {
  return [
    { id: "row", header: "#", value: (line) => v.sortedLines.indexOf(line) + 1, phone: "hidden" },
    { id: "article", header: "Article Code", value: (line) => line.articleCode, className: "font-mono" },
    {
      id: "name",
      header: "Bale Name",
      phone: "title",
      cell: (line) => (
        <button
          type="button"
          className="text-start hover:underline font-medium"
          onClick={() => m.setBaleRefArticle({ code: line.articleCode, name: line.baleName })}
        >
          {line.baleName}
        </button>
      ),
    },
    { id: "qty", header: "Qty", numeric: true, value: (line) => line.qty },
    {
      id: "weightPerBale",
      header: "Weight/Bale",
      numeric: true,
      cell: (line) => number(Number(line.weightPerBale || 0)),
    },
    { id: "totalWeight", header: "Total Weight", numeric: true, cell: (line) => number(Number(line.totalWeight || 0)) },
    m.isAdmin && {
      id: "price",
      header: v.sortedLines.some((line) => line.pricingMode === "per_kg") ? "Price/KG" : "Price/Bale",
      numeric: true,
      cell: (line) => money(invoiceLineRate(line), 2, 4),
    },
    m.isAdmin && {
      id: "total",
      header: "Total Price",
      numeric: true,
      cell: (line) => money(line.totalPrice, 2),
    },
  ];
}

/** Screen-only browsing view; the original signed/print rows are left intact. */
export function FilteredInvoiceLines({
  m,
  v,
  rows,
}: {
  m: FactoryInvoiceDetailPageModel;
  v: FactoryInvoiceView;
  rows: readonly OrderLine[];
}) {
  const money = useDisplayUsdFormatter();
  return (
    <div className="print:hidden" data-testid="invoice-filtered-lines">
      {m.canChange && (
        <p className="px-3 py-2 text-xs text-muted-foreground">
          Read-only filtered view. Clear column filters to edit prices.
        </p>
      )}
      <DataTable
        columns={invoiceColumns(m, v, money)}
        rows={rows}
        rowKey={(line, index) => line.articleCode + ":" + index}
        rowProps={(_line, index) => ({ "data-testid": "row-filtered-invoice-line-" + index })}
        emptyMessage="No invoice lines match the column filters."
        virtualize={false}
      />
    </div>
  );
}
