import { DataTable, type DataTableColumnInput } from "@/components/ui/data-table";
import { formatNumber } from "@/lib/format/numbers";
import type { OrderLine } from "../factoryinvoicedetail/types";
import type { FactoryInvoiceDetailPageModel, FactoryInvoiceView } from "./FactoryInvoiceDetailPageModel";

const number = (value: number, digits = 2) =>
  formatNumber(value, { minimumFractionDigits: 0, maximumFractionDigits: digits });

function lineRate(line: OrderLine): number {
  if (line.pricingMode !== "per_kg") return Number(line.pricePerBale || 0);
  return Number(line.totalPrice) > 0 && Number(line.totalWeight) > 0
    ? Number(line.totalPrice) / Number(line.totalWeight)
    : Number(line.pricePerKg || 0);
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
  const priceHeader = v.sortedLines.some((l) => l.pricingMode === "per_kg") ? "Price/KG" : "Price/Bale";
  const columns: ReadonlyArray<DataTableColumnInput<OrderLine>> = [
    { id: "index", header: "#", cell: (line) => v.sortedLines.indexOf(line) + 1 },
    { id: "articleCode", header: "Article Code", className: "font-mono", value: (line) => line.articleCode },
    {
      id: "baleName",
      header: "Bale Name",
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
    { id: "qty", header: "Qty", numeric: true, className: "font-mono", value: (line) => line.qty },
    {
      id: "weightPerBale",
      header: "Weight/Bale",
      numeric: true,
      className: "font-mono",
      cell: (line) => number(Number(line.weightPerBale || 0)),
    },
    {
      id: "totalWeight",
      header: "Total Weight",
      numeric: true,
      className: "font-mono",
      cell: (line) => number(Number(line.totalWeight || 0)),
    },
    m.isAdmin && {
      id: "rate",
      header: priceHeader,
      numeric: true,
      className: "font-mono",
      cell: (line) => number(lineRate(line), 4),
    },
    m.isAdmin && {
      id: "totalPrice",
      header: "Total Price",
      numeric: true,
      className: "font-mono",
      cell: (line) => number(Number(line.totalPrice || 0)),
    },
  ];

  return (
    <div className="print:hidden" data-testid="invoice-filtered-lines">
      {m.canChange && (
        <p className="px-3 py-2 text-xs text-muted-foreground">
          Read-only filtered view. Clear column filters to edit prices.
        </p>
      )}
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(line, index) => line.articleCode + ":" + index}
        rowProps={(_line, index) => ({ "data-testid": "row-filtered-invoice-line-" + index })}
        emptyMessage="No invoice lines match the column filters."
        mobileLayout="cards"
      />
    </div>
  );
}
