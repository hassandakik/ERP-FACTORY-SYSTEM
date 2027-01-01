import type { Dispatch, ReactNode, SetStateAction } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { DataTableColumn } from "@/components/ui/data-table";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { supplierProformasCatalog, supplierProformasText } from "@/i18n/catalog/supplier-proformas";
import { DraftActions, DraftNumber, DraftText, type LineDraft } from "./proformaLineDraftCells";
import type { ProformaLine } from "./supplierProformaLineModel";
import type { useProformaLineFilters } from "./useProformaLineFilters";
import { calculateLineTotal } from "./useSupplierProformasData";
import type { useSupplierProformasState } from "./useSupplierProformasState";

type State = ReturnType<typeof useSupplierProformasState>;

/** The blank line being added, listed above the saved ones. */
export const NEW_LINE = Symbol("new line");
export type LineRow = ProformaLine | typeof NEW_LINE;

function SavedLineActions({
  line,
  startEdit,
  setPendingDelete,
  deleteLineMutation,
}: { line: ProformaLine } & Pick<LineTableProps, "startEdit" | "setPendingDelete" | "deleteLineMutation">) {
  const { t } = useModuleTranslation(supplierProformasCatalog);
  return (
    <div className="flex items-center justify-end gap-1">
      <Button
        aria-label={t("supplier-proformas.edit")}
        size="icon"
        variant="ghost"
        onClick={() => startEdit(line)}
        data-testid={`button-edit-line-${line.id}`}
      >
        <Pencil className="h-3 w-3" />
      </Button>
      <Button
        aria-label={t("supplier-proformas.delete")}
        size="icon"
        variant="ghost"
        onClick={() => setPendingDelete(() => () => deleteLineMutation.mutate(line.id))}
        disabled={deleteLineMutation.isPending}
        data-testid={`button-delete-line-${line.id}`}
      >
        <Trash2 className="h-3 w-3" />
      </Button>
    </div>
  );
}

interface LineTableProps extends Pick<
  State,
  | "addLineMutation"
  | "newLine"
  | "setNewLine"
  | "setAddingLine"
  | "editingLineId"
  | "editLineData"
  | "setEditLineData"
  | "updateLineMutation"
  | "setEditingLineId"
  | "startEdit"
> {
  filters: ReturnType<typeof useProformaLineFilters>;
  recordChanges: { allowed: boolean };
  setPendingDelete: Dispatch<SetStateAction<(() => void) | null>>;
  deleteLineMutation: { mutate: (id: number) => void; isPending: boolean };
  /** Totals of every line, whatever the column filters show; none without lines. */
  totals: { qty: number; amount: number } | undefined;
}

/** How a cell reads: the saved value, or the field for it while the line is being typed. */
function lineCells({
  newLine,
  setNewLine,
  editingLineId,
  editLineData,
  setEditLineData,
}: Pick<LineTableProps, "newLine" | "setNewLine" | "editingLineId" | "editLineData" | "setEditLineData">) {
  const draftOf = (line: LineRow): LineDraft | null => {
    if (line === NEW_LINE) {
      return { values: newLine, change: (part) => setNewLine({ ...newLine, ...part }), isNew: true };
    }
    if (line.id !== editingLineId) return null;
    return { values: editLineData, change: (part) => setEditLineData({ ...editLineData, ...part }), isNew: false };
  };
  /** Shows the saved value, or the field for it while the line is being typed. */
  const cell =
    (saved: (line: ProformaLine) => ReactNode, typed: (draft: LineDraft) => ReactNode) => (line: LineRow) => {
      const draft = draftOf(line);
      if (draft) return typed(draft);
      return line === NEW_LINE ? null : saved(line);
    };
  /** Saved values keep their look; fields sit in a plain cell. */
  const look = (saved: string) => (line: LineRow) => (draftOf(line) ? "" : saved);
  return { cell, look };
}

type LineCells = ReturnType<typeof lineCells>;

const text = supplierProformasText;
const totalClass = "font-mono font-semibold";

function descriptionColumns(
  { cell, look }: LineCells,
  { filters, totals }: Pick<LineTableProps, "filters" | "totals">
): DataTableColumn<LineRow>[] {
  return [
    {
      id: "barcode",
      header: text("supplier-proformas.barcode"),
      headerMenu: filters.head("barcode"),
      className: look("font-mono text-xs"),
      cell: cell(
        (line) => line.barcode,
        (draft) => (
          <DraftText
            draft={draft}
            field="barcode"
            label={text("supplier-proformas.barcode")}
            testId="input-new-barcode"
          />
        )
      ),
      footer: totals && text("supplier-proformas.total"),
      footerClassName: "font-semibold",
    },
    {
      id: "item",
      header: text("supplier-proformas.itemName"),
      headerMenu: filters.head("item"),
      className: look("text-sm"),
      cell: cell(
        (line) => line.itemName,
        (draft) => (
          <DraftText
            draft={draft}
            field="itemName"
            label={text("supplier-proformas.itemName")}
            testId="input-new-itemname"
          />
        )
      ),
    },
  ];
}

function amountColumns(
  { cell, look }: LineCells,
  { filters, totals }: Pick<LineTableProps, "filters" | "totals">
): DataTableColumn<LineRow>[] {
  return [
    {
      id: "qty",
      header: text("supplier-proformas.qty"),
      headerMenu: filters.head("qty"),
      headerClassName: "text-end",
      className: look("text-end font-mono"),
      cell: cell(
        (line) => line.qty,
        (draft) => (
          <DraftNumber draft={draft} field="qty" label={text("supplier-proformas.qty")} testId="input-new-qty" />
        )
      ),
      footer: totals && <span data-testid="total-proforma-qty">{totals.qty}</span>,
      footerClassName: `text-end ${totalClass}`,
    },
    {
      id: "price",
      header: "Price/Bale",
      headerMenu: filters.head("price"),
      headerClassName: "text-end",
      className: look("text-end font-mono"),
      cell: cell(
        (line) => parseFloat(line.pricePerBale).toFixed(2),
        (draft) => <DraftNumber draft={draft} field="pricePerBale" label="Price/Bale" testId="input-new-price" />
      ),
    },
    {
      id: "total",
      header: text("supplier-proformas.totalAmount"),
      headerMenu: filters.head("total"),
      align: "end",
      className: "font-mono",
      cell: cell(
        (line) => calculateLineTotal(line.qty, line.pricePerBale).toFixed(2),
        ({ values }) => calculateLineTotal(values.qty, values.pricePerBale).toFixed(2)
      ),
      footer: totals && <span data-testid="total-proforma-amount">{totals.amount.toFixed(2)}</span>,
      footerClassName: totalClass,
    },
  ];
}

function LineActions({ line, ...props }: LineTableProps & { line: LineRow }) {
  const { newLine, editingLineId, editLineData } = props;
  if (line === NEW_LINE) {
    return (
      <DraftActions
        isNew
        saving={props.addLineMutation.isPending}
        onSave={() => props.addLineMutation.mutate(newLine)}
        onCancel={() => props.setAddingLine(false)}
      />
    );
  }
  if (line.id === editingLineId) {
    return (
      <DraftActions
        isNew={false}
        saving={props.updateLineMutation.isPending}
        onSave={() => props.updateLineMutation.mutate({ id: line.id, data: editLineData })}
        onCancel={() => props.setEditingLineId(null)}
      />
    );
  }
  return props.recordChanges.allowed && <SavedLineActions line={line} {...props} />;
}

export function proformaLineTableColumns(props: LineTableProps): DataTableColumn<LineRow>[] {
  const cells = lineCells(props);
  return [
    ...descriptionColumns(cells, props),
    ...amountColumns(cells, props),
    {
      id: "actions",
      header: text("supplier-proformas.actions"),
      align: "end",
      phone: "actions",
      cell: (line) => <LineActions line={line} {...props} />,
    },
  ];
}
