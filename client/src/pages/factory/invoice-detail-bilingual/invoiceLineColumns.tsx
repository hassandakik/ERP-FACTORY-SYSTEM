// The columns of an invoice's lines: the full list (prices can be edited) and the filtered, read-only one.
import type { ReactNode } from "react";
import { Pencil } from "lucide-react";
import type { DataTableColumn } from "@/components/ui/data-table";
import { NumericInput } from "@/components/ui/numeric-input";
import { formatCount, formatNumber } from "@/lib/format/numbers";
import { sumRows } from "@/lib/sumRows";
import { cn } from "@/lib/utils";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog, factorySalesText } from "@/i18n/catalog/factory-sales";
import type { OrderDetail, OrderLine } from "../factoryinvoicedetail/types";
import type { FactoryInvoiceDetailPageModel, FactoryInvoiceView } from "./FactoryInvoiceDetailPageModel";

type InvoiceLineField = "article" | "name" | "quantity" | "weightPerBale" | "weight";

interface InvoiceLineColumnOptions {
  m: FactoryInvoiceDetailPageModel;
  v: FactoryInvoiceView;
  order: OrderDetail;
  /** The filter menu that heads a column, when the lines can be filtered. */
  heading: (field: InvoiceLineField) => ReactNode;
  /** The filtered list: nothing can be edited in it. */
  readOnly?: boolean;
}

const number = (value: string | number | null | undefined, digits = 2) =>
  formatNumber(Number(value || 0), { minimumFractionDigits: 0, maximumFractionDigits: digits });

function invoiceLineRate(line: OrderLine): number {
  if (line.pricingMode !== "per_kg") return Number(line.pricePerBale || 0);
  const price = Number(line.totalPrice);
  const weight = Number(line.totalWeight);
  return price > 0 && weight > 0 ? price / weight : Number(line.pricePerKg || 0);
}

export function invoiceLineColumns(options: InvoiceLineColumnOptions): DataTableColumn<OrderLine>[] {
  const { m, v, heading, readOnly = false } = options;
  const testId =
    (name: string) =>
    (_: OrderLine, index: number): Record<`data-${string}`, string> =>
      readOnly ? {} : { "data-testid": `text-${name}-${index}` };
  return [
    {
      id: "position",
      header: "#",
      phone: "hidden",
      headerClassName: "w-[50px]",
      className: "text-muted-foreground",
      cell: (line) => v.sortedLines.indexOf(line) + 1,
    },
    {
      id: "article",
      header: factorySalesText("factory-sales.articleCode"),
      headerMenu: heading("article"),
      className: "font-mono text-sm",
      cellProps: testId("article-code"),
      cell: (line) => line.articleCode,
    },
    {
      id: "name",
      header: factorySalesText("factory-sales.baleName"),
      headerMenu: heading("name"),
      cellProps: testId("bale-name"),
      cell: (line, index) => <BaleReferencesButton m={m} line={line} idx={readOnly ? undefined : index} />,
    },
    {
      id: "quantity",
      header: factorySalesText("factory-sales.qty"),
      headerMenu: heading("quantity"),
      align: "end",
      className: "font-mono",
      cellProps: testId("qty"),
      cell: (line) => line.qty,
      total: (rows) => formatCount(sumRows(rows, (line) => line.qty)),
      footerClassName: "font-mono",
    },
    {
      id: "weightPerBale",
      header: factorySalesText("factory-sales.weightBale"),
      headerMenu: heading("weightPerBale"),
      align: "end",
      className: "font-mono",
      cellProps: testId("weight-per-bale"),
      cell: (line) => number(line.weightPerBale),
    },
    {
      id: "weight",
      header: factorySalesText("factory-sales.totalWeight"),
      headerMenu: heading("weight"),
      align: "end",
      className: "font-mono",
      cellProps: testId("total-weight"),
      cell: (line) => number(line.totalWeight),
      total: (rows) => number(sumRows(rows, (line) => line.totalWeight)),
      footerClassName: "font-mono",
    },
    ...(m.isAdmin ? priceColumns(options, testId) : []),
  ];
}

/** The two amounts only an admin sees, left off paper when the invoice hides its selling prices. */
function priceColumns(
  { m, v, order, readOnly = false }: InvoiceLineColumnOptions,
  testId: (name: string) => (line: OrderLine, index: number) => { [key: `data-${string}`]: string }
): DataTableColumn<OrderLine>[] {
  const paper = m.hideExportSelling ? "print:hidden" : undefined;
  const pricesOpen = v.isVerifiedStatus || order.status === "FINALIZED";
  const priceLabel = v.sortedLines.some((line) => line.pricingMode === "per_kg")
    ? factorySalesText("factory-sales.priceKg")
    : factorySalesText("factory-sales.priceBale2");
  return [
    {
      id: "price",
      header: priceLabel,
      headerMenu: pricesOpen ? (
        <>
          {priceLabel}
          <Pencil className="inline ms-1 h-3 w-3 text-muted-foreground" />
        </>
      ) : undefined,
      align: "end",
      headerClassName: paper,
      className: cn("font-mono", paper),
      cellProps: testId("price-per-bale"),
      cell: (line, index) =>
        pricesOpen && !readOnly && line.pricingMode !== "per_kg" ? (
          <EditableLinePrice m={m} line={line} idx={index} />
        ) : (
          number(invoiceLineRate(line), 4)
        ),
    },
    {
      id: "totalPrice",
      header: factorySalesText("factory-sales.totalPrice"),
      align: "end",
      headerClassName: paper,
      className: cn("font-mono font-semibold", paper),
      cellProps: testId("total-price"),
      cell: (line) => number(line.totalPrice),
      total: (rows) => number(sumRows(rows, (line) => line.totalPrice)),
      footerClassName: "font-mono",
    },
  ];
}

function EditableLinePrice({ m, line, idx }: { m: FactoryInvoiceDetailPageModel; line: OrderLine; idx: number }) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  if (m.editingArticleCode === line.articleCode) {
    return (
      <NumericInput
        ref={m.inputRef}
        min="0"
        step="any"
        value={m.editValue}
        onChange={(e) => m.setEditValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") m.commitEdit(line.articleCode);
          if (e.key === "Escape") m.cancelEdit();
        }}
        onBlur={() => m.commitEdit(line.articleCode)}
        className="h-7 w-28 text-end font-mono p-1 ms-auto"
        disabled={m.repriceArticleMutation.isPending}
        data-testid={`input-price-${idx}`}
      />
    );
  }
  return (
    <button
      onClick={() => m.startEdit(line.articleCode, line.pricePerBale)}
      disabled={!m.canChange}
      className="group flex items-center justify-end gap-1 w-full hover-elevate rounded-md px-1 py-0.5"
      data-testid={`button-edit-price-${idx}`}
      title={m.recordChanges.reason ?? t("factory-sales.clickToEditPrice")}
    >
      <span>{formatNumber(invoiceLineRate(line), { minimumFractionDigits: 0, maximumFractionDigits: 4 })}</span>
      <Pencil className="h-3 w-3 text-muted-foreground invisible group-hover:visible touch:visible" />
    </button>
  );
}

/** The bale name; it opens the references of the bales in this line. */
function BaleReferencesButton({
  m,
  line,
  idx,
}: {
  m: FactoryInvoiceDetailPageModel;
  line: OrderLine;
  idx: number | undefined;
}) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <button
      type="button"
      className="text-start hover-elevate rounded-md px-1 -mx-1 py-0.5 font-medium underline-offset-2 hover:underline"
      onClick={() => m.setBaleRefArticle({ code: line.articleCode, name: line.baleName })}
      data-testid={idx === undefined ? undefined : `button-bale-refs-${idx}`}
      title={t("factory-sales.clickToSeeAll")}
    >
      {line.baleName}
    </button>
  );
}
