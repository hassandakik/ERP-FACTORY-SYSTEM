// Columns of a proforma's price lines (./ProformaLinesTable.tsx).
import { formatUsd } from "@/lib/moneyDisplay";
import { Button } from "@/components/ui/button";
import { NumericInput } from "@/components/ui/numeric-input";
import { Pencil, Trash2 } from "lucide-react";
import { effectivePricePerBale } from "./utils";
import type { ProformaLine } from "./types";
import { ghostIcon } from "@/pages/factory/shared/proformaA11y";
import { factorySalesText, FactorySalesMessage } from "@/i18n/catalog/factory-sales";
import { type DataTableColumn } from "@/components/ui/data-table";
import type { ProformaLinesTableProps } from "./ProformaLinesTable";
import { formatFixed } from "@/lib/format";

type Translate = typeof factorySalesText;

export function nameColumns(t: Translate): DataTableColumn<ProformaLine>[] {
  return [
    {
      id: "articleCode",
      header: t("factory-sales.articleCode"),
      phone: "subtitle",
      headerClassName: "text-brand-soft-foreground",
      className: "py-3 font-mono text-xs text-muted-foreground",
      cellProps: (line) => ({ "data-testid": `text-article-code-${line.id}` }),
      cell: (line) => line.articleCode,
    },
    {
      id: "productName",
      header: t("factory-sales.productName"),
      phone: "title",
      className: "py-3 text-sm font-semibold",
      cellProps: (line) => ({ "data-testid": `text-product-name-${line.id}` }),
      cell: (line) => line.productName,
    },
  ];
}

export function quantityColumn({
  t,
  canEdit,
  inlineQtyLineId,
  inlineQtyValue,
  onInlineQtyValueChange,
  onInlineQtyEdit,
  onInlineQtyCancel,
  onCommitInlineQty,
}: { t: Translate } & Pick<
  ProformaLinesTableProps,
  | "canEdit"
  | "inlineQtyLineId"
  | "inlineQtyValue"
  | "onInlineQtyValueChange"
  | "onInlineQtyEdit"
  | "onInlineQtyCancel"
  | "onCommitInlineQty"
>): DataTableColumn<ProformaLine> {
  return {
    id: "quantity",
    header: t("factory-sales.qty"),
    numeric: true,
    className: "py-3 font-mono",
    cellProps: (line) => ({ "data-testid": `text-quantity-${line.id}` }),
    cell: (line) =>
      canEdit && inlineQtyLineId === line.id ? (
        <NumericInput
          min="1"
          className="w-20 h-7 text-end font-mono text-sm ms-auto"
          value={inlineQtyValue}
          onChange={(e) => onInlineQtyValueChange(e.target.value)}
          onBlur={() => onCommitInlineQty(line.id)}
          onKeyDown={(e) => {
            if (e.key === "ArrowUp" || e.key === "ArrowDown") e.preventDefault();
            if (e.key === "Enter") onCommitInlineQty(line.id);
            if (e.key === "Escape") onInlineQtyCancel();
          }}
          autoFocus
          data-testid={`input-inline-qty-${line.id}`}
        />
      ) : canEdit ? (
        <button
          className="font-mono hover:underline hover:text-primary cursor-pointer w-full text-end"
          title={t("factory-sales.clickToEditQuantity")}
          onClick={() => onInlineQtyEdit(line.id, line.quantity)}
          data-testid={`button-inline-qty-${line.id}`}
        >
          {line.quantity}
        </button>
      ) : (
        <span className="font-mono">{line.quantity}</span>
      ),
  };
}

export function weightColumns(t: Translate): DataTableColumn<ProformaLine>[] {
  return [
    {
      id: "kgBale",
      header: <FactorySalesMessage k="factory-sales.kgBale" />,
      numeric: true,
      className: "py-3 font-mono text-sm text-muted-foreground",
      cellProps: (line) => ({ "data-testid": `text-kg-bale-${line.id}` }),
      cell: (line) => {
        const weight = parseFloat(line.weightPerBaleKg || "0");
        return formatFixed(weight, weight % 1 === 0 ? 0 : 2);
      },
    },
    {
      id: "totalKg",
      header: t("factory-sales.totalKg"),
      numeric: true,
      className: "py-2.5 font-mono text-sm text-muted-foreground",
      cellProps: (line) => ({ "data-testid": `text-total-kg-${line.id}` }),
      cell: (line) => {
        const total = line.quantity * parseFloat(line.weightPerBaleKg || "0");
        if (total <= 0) return "—";
        return formatFixed(total, total % 1 === 0 ? 0 : 1);
      },
    },
  ];
}

export function priceColumn(formatAmount: ProformaLinesTableProps["formatAmount"]): DataTableColumn<ProformaLine> {
  return {
    id: "price",
    header: <FactorySalesMessage k="factory-sales.priceBale2" />,
    numeric: true,
    className: "py-3 font-mono font-semibold",
    cellProps: (line) => ({ "data-testid": `text-price-${line.id}` }),
    cell: (line) => (
      <>
        {formatAmount(effectivePricePerBale(line))}
        {line.pricingMode === "per_kg" && line.pricePerKg && (
          <div className="text-[11px] text-muted-foreground font-normal">
            {formatUsd(parseFloat(line.pricePerKg))}/kg
          </div>
        )}
      </>
    ),
  };
}

export function actionsColumn({
  t,
  onEditLine,
  onDeleteLine,
  deleteLinePending,
}: { t: Translate } & Pick<
  ProformaLinesTableProps,
  "onEditLine" | "onDeleteLine" | "deleteLinePending"
>): DataTableColumn<ProformaLine> {
  return {
    id: "actions",
    header: "",
    label: t("factory-sales.actions"),
    width: "72px",
    phone: "actions",
    className: "py-3",
    cell: (line) => (
      <div className="flex items-center gap-0.5 justify-end">
        <Button
          {...ghostIcon(t("factory-sales.edit"))}
          className="h-7 w-7"
          onClick={() => onEditLine(line)}
          data-testid={`button-edit-line-${line.id}`}
        >
          <Pencil className="h-3 w-3" />
        </Button>
        <Button
          {...ghostIcon(t("factory-sales.delete"))}
          className="h-7 w-7"
          onClick={() => onDeleteLine(line)}
          disabled={deleteLinePending}
          data-testid={`button-delete-line-${line.id}`}
        >
          <Trash2 className="h-3 w-3 text-destructive/70" />
        </Button>
      </div>
    ),
  };
}
