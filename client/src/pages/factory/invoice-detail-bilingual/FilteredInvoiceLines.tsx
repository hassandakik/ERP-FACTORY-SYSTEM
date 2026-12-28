import { DataTable, type DataTableColumnInput } from "@/components/ui/data-table";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { formatNumber, formatCount } from "@/lib/format/numbers";
import type { OrderLine } from "../factoryinvoicedetail/types";
import type { FactoryInvoiceDetailPageModel, FactoryInvoiceView } from "./FactoryInvoiceDetailPageModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog, factorySalesText } from "@/i18n/catalog/factory-sales";
import { sumRows } from "@/lib/sumRows";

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
    {
      id: "article",
      header: factorySalesText("factory-sales.articleCode"),
      value: (line) => line.articleCode,
      className: "font-mono",
    },
    {
      id: "name",
      header: factorySalesText("factory-sales.baleName"),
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
    {
      id: "qty",
      header: factorySalesText("factory-sales.qty"),
      numeric: true,
      value: (line) => line.qty,
      total: (rows) => formatCount(sumRows(rows, (line) => line.qty)),
    },
    {
      id: "weightPerBale",
      header: factorySalesText("factory-sales.weightBale"),
      numeric: true,
      cell: (line) => number(Number(line.weightPerBale || 0)),
    },
    {
      id: "totalWeight",
      header: factorySalesText("factory-sales.totalWeight"),
      numeric: true,
      cell: (line) => number(Number(line.totalWeight || 0)),
      total: (rows) => number(sumRows(rows, (line) => line.totalWeight)),
    },
    m.isAdmin && {
      id: "price",
      header: v.sortedLines.some((line) => line.pricingMode === "per_kg")
        ? factorySalesText("factory-sales.priceKg")
        : factorySalesText("factory-sales.priceBale2"),
      numeric: true,
      cell: (line) => money(invoiceLineRate(line), 2, 4),
    },
    m.isAdmin && {
      id: "total",
      header: factorySalesText("factory-sales.totalPrice"),
      numeric: true,
      cell: (line) => money(line.totalPrice, 2),
      total: (rows) =>
        money(
          sumRows(rows, (line) => line.totalPrice),
          2
        ),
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
  const { t } = useModuleTranslation(factorySalesCatalog);
  const money = useDisplayUsdFormatter();
  return (
    <div className="print:hidden" data-testid="invoice-filtered-lines">
      {m.canChange && (
        <p className="px-3 py-2 text-xs text-muted-foreground">{t("factory-sales.readOnlyFilteredView")}</p>
      )}
      <DataTable
        columns={invoiceColumns(m, v, money)}
        rows={rows}
        rowKey={(line, index) => line.articleCode + ":" + index}
        rowProps={(_line, index) => ({ "data-testid": "row-filtered-invoice-line-" + index })}
        emptyMessage={t("factory-sales.noInvoiceLinesMatch")}
        virtualize={false}
      />
    </div>
  );
}
