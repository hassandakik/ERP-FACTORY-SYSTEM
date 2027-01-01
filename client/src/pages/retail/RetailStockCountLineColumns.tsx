import type { ClientErrorLike } from "@/lib/clientError";
import type { ReactNode } from "react";
import type { UseMutationResult } from "@tanstack/react-query";

import type { DataTableColumn } from "@/components/ui/data-table";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { RetailStockCountSession, RetailStockCountSessionLine } from "@/pages/pos/retailTypes";

import { LINE_STATUS_LABELS, lineStatusClass } from "./useRetailStockCountState";
import { RetailMessage, retailText } from "@/i18n/catalog/retail";

const COUNT_INPUT = {
  type: "number",
  min: "0",
  step: "1",
  get "aria-label"() {
    return retailText("retail.counted");
  },
} as const;
const RECOUNT_CHECKBOX = {
  type: "checkbox",
  get "aria-label"() {
    return retailText("retail.recount");
  },
} as const;

export type CountLineDisplay = RetailStockCountSessionLine & { difference: number | null; statusLabel: string };
export type CountLineField =
  "product" | "color" | "size" | "barcode" | "expected" | "counted" | "difference" | "status" | "notes";

type LineMutation = UseMutationResult<
  RetailStockCountSession,
  ClientErrorLike,
  { line: RetailStockCountSessionLine; countedQuantity?: number; recountRequired?: boolean; notes?: string },
  unknown
>;

const untranslated = () => ({ "data-no-translate": "" });

/** Columns of a stock-count session's line table. */
export function countLineColumns({
  header,
  canCount,
  canChangeRecount,
  lineMutation,
}: {
  header: (field: CountLineField) => ReactNode;
  canCount: boolean;
  canChangeRecount: boolean;
  lineMutation: LineMutation;
}): DataTableColumn<CountLineDisplay>[] {
  return [
    {
      id: "product",
      header: header("product"),
      label: retailText("retail.product"),
      cellProps: untranslated,
      cell: (line) => (
        <>
          <div className="font-medium">{line.name}</div>
          <div className="text-xs text-muted-foreground">
            {line.brand} · {line.code}
          </div>
        </>
      ),
    },
    {
      id: "color",
      header: header("color"),
      label: retailText("retail.color"),
      cellProps: untranslated,
      cell: (line) => line.color,
    },
    {
      id: "size",
      header: header("size"),
      label: retailText("retail.size"),
      cellProps: untranslated,
      cell: (line) => line.size,
    },
    {
      id: "barcode",
      header: header("barcode"),
      label: retailText("retail.barcode"),
      className: "text-xs",
      cellProps: untranslated,
      cell: (line) => line.barcode,
    },
    {
      id: "expected",
      header: header("expected"),
      label: retailText("retail.expected"),
      align: "end",
      cell: (line) => line.expectedQuantity,
    },
    {
      id: "counted",
      header: header("counted"),
      label: retailText("retail.counted"),
      align: "end",
      cell: (line) =>
        canCount ? <CountedQuantityInput line={line} lineMutation={lineMutation} /> : (line.countedQuantity ?? "—"),
    },
    {
      id: "difference",
      header: header("difference"),
      label: retailText("retail.difference"),
      align: "end",
      className: (line) => (line.difference ? "font-medium" : undefined),
      cell: (line) => (line.difference === null ? "—" : line.difference > 0 ? `+${line.difference}` : line.difference),
    },
    {
      id: "status",
      header: header("status"),
      label: retailText("retail.status"),
      className: (line) => cn(lineStatusClass(line.status)),
      cell: (line) => (
        <>
          {LINE_STATUS_LABELS[line.status]}
          {line.recountRequired && (
            <span className="ms-1 text-xs">
              <RetailMessage k="retail.retailStockCountLineColumns.recount" />
            </span>
          )}
        </>
      ),
    },
    {
      id: "notes",
      header: header("notes"),
      label: retailText("retail.notes"),
      className: "text-xs text-muted-foreground",
      cellProps: untranslated,
      cell: (line) => line.notes ?? "",
    },
    {
      id: "recount",
      header: retailText("retail.recount"),
      cell: (line) => (
        <input
          {...RECOUNT_CHECKBOX}
          checked={line.recountRequired}
          disabled={!canChangeRecount}
          onChange={(event) => lineMutation.mutate({ line, recountRequired: event.target.checked })}
          data-testid="stock-count-line-recount"
        />
      ),
    },
  ];
}

function CountedQuantityInput({ line, lineMutation }: { line: CountLineDisplay; lineMutation: LineMutation }) {
  return (
    <Input
      {...COUNT_INPUT}
      defaultValue={line.countedQuantity ?? ""}
      className="h-8 w-24 text-end"
      onBlur={(event) => {
        const raw = event.target.value;
        if (raw === "") return;
        const value = Number(raw);
        if (!Number.isFinite(value) || value < 0) return;
        if (value === line.countedQuantity) return;
        lineMutation.mutate({ line, countedQuantity: value });
      }}
      data-testid="stock-count-line-quantity"
    />
  );
}
