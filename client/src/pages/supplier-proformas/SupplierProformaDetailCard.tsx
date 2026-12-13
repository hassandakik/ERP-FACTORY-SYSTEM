import { StockReportColumnControls, useStockReportColumnMenus } from "@/pages/stock-ledger/stockReportColumnMenus";
// Extracted from ./SupplierProformas.tsx
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Badge } from "@/components/ui/badge";
import { ExportButton } from "@/components/export/ReportExportMenu";
import { Plus, Trash2, Upload, FileText, Pencil, Save, X } from "lucide-react";
import { calculateLineTotal } from "./useSupplierProformasData";
import { SupplierProformasTableRowSection } from "./useSupplierProformasState";
import type { Proforma } from "@/pages/supplier-proformas/supplierProformaLineModel";
import type { ProformaLine } from "@/pages/supplier-proformas/supplierProformaLineModel";
import type { ExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { RefObject } from "react";
import type { useSupplierProformasState } from "./useSupplierProformasState";
import type { UseMutationResult } from "@tanstack/react-query";
import type { ClientErrorLike } from "@/lib/clientError";

export function SupplierProformaDetailCard({
  selectedProformaId,
  selectedProforma,
  lines,
  recordChanges,
  setImportTarget,
  fileInputRef,
  exportProformaExcel,
  setAddingLine,
  addingLine,
  addLineMutation,
  newLine,
  setNewLine,
  editingLineId,
  editLineData,
  setEditLineData,
  updateLineMutation,
  setEditingLineId,
  startEdit,
  setPendingDelete,
  deleteLineMutation,
  totalQty,
  totalAmount,
}: {
  selectedProformaId: number | null;
  selectedProforma: Proforma | undefined;
  lines: ProformaLine[];
  recordChanges: ExistingRecordChangeAccess;
  setImportTarget: Dispatch<SetStateAction<number | null>>;
  fileInputRef: RefObject<HTMLInputElement | null>;
  exportProformaExcel: () => Promise<void>;
  setAddingLine: Dispatch<SetStateAction<boolean>>;
  addingLine: boolean;
  addLineMutation: ReturnType<typeof useSupplierProformasState>["addLineMutation"];
  newLine: { barcode: string; itemName: string; qty: string; weightPerBale: string; pricePerBale: string };
  setNewLine: Dispatch<
    SetStateAction<{ barcode: string; itemName: string; qty: string; weightPerBale: string; pricePerBale: string }>
  >;
  editingLineId: number | null;
  editLineData: { barcode: string; itemName: string; qty: string; weightPerBale: string; pricePerBale: string };
  setEditLineData: Dispatch<
    SetStateAction<{ barcode: string; itemName: string; qty: string; weightPerBale: string; pricePerBale: string }>
  >;
  updateLineMutation: ReturnType<typeof useSupplierProformasState>["updateLineMutation"];
  setEditingLineId: Dispatch<SetStateAction<number | null>>;
  startEdit: (line: ProformaLine) => void;
  setPendingDelete: Dispatch<SetStateAction<(() => void) | null>>;
  deleteLineMutation: UseMutationResult<void, ClientErrorLike, number, unknown>;
  totalQty: number;
  totalAmount: number;
}) {
  const filters = useProformaLineFilters(lines, selectedProforma, addingLine, editingLineId);
  return (
    <div className="lg:col-span-2">
      {selectedProformaId && selectedProforma ? (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0">
            <div>
              <CardTitle className="text-lg">{selectedProforma.reference}</CardTitle>
              {selectedProforma.notes && <p className="text-xs text-muted-foreground mt-1">{selectedProforma.notes}</p>}
            </div>
            <div className="flex items-center gap-2">
              <Badge variant="secondary">{lines.length} items</Badge>
              {recordChanges.allowed && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setImportTarget(selectedProformaId);
                    fileInputRef.current?.click();
                  }}
                  data-testid="button-import-lines"
                >
                  <Upload className="me-1 h-3 w-3" />
                  Import Excel
                </Button>
              )}
              <ExportButton size="sm" onClick={() => void exportProformaExcel()} data-testid="button-export-excel" />
              {recordChanges.allowed && (
                <Button size="sm" onClick={() => setAddingLine(true)} data-testid="button-add-line">
                  <Plus className="me-1 h-3 w-3" />
                  Add Line
                </Button>
              )}
            </div>
          </CardHeader>
          <CardContent>
            <ProformaLineFilterControls menus={filters.menus} editing={filters.editing} />
            <Table mobileLayout="cards">
              <TableHeader className="sticky top-0 z-30 bg-background">
                <TableRow>
                  <TableHead>{filters.head("barcode")}</TableHead>
                  <TableHead>{filters.head("item")}</TableHead>
                  <TableHead className="text-end">{filters.head("qty")}</TableHead>
                  <TableHead className="text-end">{filters.head("price")}</TableHead>
                  <TableHead className="text-end">{filters.head("total")}</TableHead>
                  <TableHead className="text-end">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {addingLine && (
                  <SupplierProformasTableRowSection
                    addLineMutation={addLineMutation}
                    newLine={newLine}
                    setAddingLine={setAddingLine}
                    setNewLine={setNewLine}
                  />
                )}
                {filters.shownLines.map((line) => (
                  <TableRow key={line.id} data-testid={`row-line-${line.id}`}>
                    {editingLineId === line.id ? (
                      <>
                        <TableCell>
                          <Input
                            value={editLineData.barcode}
                            onChange={(e) => setEditLineData({ ...editLineData, barcode: e.target.value })}
                            className="h-8 text-xs"
                          />
                        </TableCell>
                        <TableCell>
                          <Input
                            value={editLineData.itemName}
                            onChange={(e) => setEditLineData({ ...editLineData, itemName: e.target.value })}
                            className="h-8 text-xs"
                          />
                        </TableCell>
                        <TableCell>
                          <NumericInput
                            value={editLineData.qty}
                            onChange={(e) => setEditLineData({ ...editLineData, qty: e.target.value })}
                            className="h-8 text-xs w-16 text-end"
                          />
                        </TableCell>
                        <TableCell>
                          <NumericInput
                            step="0.01"
                            value={editLineData.pricePerBale}
                            onChange={(e) => setEditLineData({ ...editLineData, pricePerBale: e.target.value })}
                            className="h-8 text-xs w-20 text-end"
                          />
                        </TableCell>
                        <TableCell className="text-end font-mono">
                          {calculateLineTotal(editLineData.qty, editLineData.pricePerBale).toFixed(2)}
                        </TableCell>
                        <TableCell className="text-end">
                          <div className="flex items-center justify-end gap-1">
                            <Button
                              aria-label="Save"
                              size="icon"
                              variant="ghost"
                              onClick={() => updateLineMutation.mutate({ id: line.id, data: editLineData })}
                              disabled={updateLineMutation.isPending}
                            >
                              <Save className="h-3 w-3" />
                            </Button>
                            <Button
                              aria-label="Cancel"
                              size="icon"
                              variant="ghost"
                              onClick={() => setEditingLineId(null)}
                            >
                              <X className="h-3 w-3" />
                            </Button>
                          </div>
                        </TableCell>
                      </>
                    ) : (
                      <>
                        <TableCell className="font-mono text-xs">{line.barcode}</TableCell>
                        <TableCell className="text-sm">{line.itemName}</TableCell>
                        <TableCell className="text-end font-mono">{line.qty}</TableCell>
                        <TableCell className="text-end font-mono">{parseFloat(line.pricePerBale).toFixed(2)}</TableCell>
                        <TableCell className="text-end font-mono">
                          {calculateLineTotal(line.qty, line.pricePerBale).toFixed(2)}
                        </TableCell>
                        <TableCell className="text-end">
                          {recordChanges.allowed && (
                            <div className="flex items-center justify-end gap-1">
                              <Button
                                aria-label="Edit"
                                size="icon"
                                variant="ghost"
                                onClick={() => startEdit(line)}
                                data-testid={`button-edit-line-${line.id}`}
                              >
                                <Pencil className="h-3 w-3" />
                              </Button>
                              <Button
                                aria-label="Delete"
                                size="icon"
                                variant="ghost"
                                onClick={() => setPendingDelete(() => () => deleteLineMutation.mutate(line.id))}
                                disabled={deleteLineMutation.isPending}
                                data-testid={`button-delete-line-${line.id}`}
                              >
                                <Trash2 className="h-3 w-3" />
                              </Button>
                            </div>
                          )}
                        </TableCell>
                      </>
                    )}
                  </TableRow>
                ))}
                <ProformaLinesEmptyRow
                  show={filters.shownLines.length === 0 && !addingLine}
                  filtered={filters.menus.active}
                />
              </TableBody>
              {lines.length > 0 && (
                <TableFooter>
                  <TableRow data-testid="row-proforma-totals">
                    <TableCell colSpan={2} className="font-semibold">
                      Total
                    </TableCell>
                    <TableCell className="text-end font-mono font-semibold" data-testid="total-proforma-qty">
                      {totalQty}
                    </TableCell>
                    <TableCell />
                    <TableCell className="text-end font-mono font-semibold" data-testid="total-proforma-amount">
                      {totalAmount.toFixed(2)}
                    </TableCell>
                    <TableCell />
                  </TableRow>
                </TableFooter>
              )}
            </Table>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="flex items-center justify-center py-16">
            <div className="text-center text-muted-foreground">
              <FileText className="h-12 w-12 mx-auto mb-3 opacity-50" />
              <p className="text-sm">Select a proforma from the list or create a new one</p>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

const proformaLineColumns = [
  { id: "barcode", label: "Barcode", kind: "text", value: (line: ProformaLine) => line.barcode },
  { id: "item", label: "Item Name", kind: "text", value: (line: ProformaLine) => line.itemName },
  { id: "qty", label: "Qty", kind: "number", value: (line: ProformaLine) => line.qty },
  { id: "price", label: "Price/Bale", kind: "number", value: (line: ProformaLine) => line.pricePerBale },
  {
    id: "total",
    label: "Total Amount",
    kind: "number",
    value: (line: ProformaLine) => calculateLineTotal(line.qty, line.pricePerBale),
  },
] as const;
type ProformaLineColumnId = (typeof proformaLineColumns)[number]["id"];

// Filters are display-only and are switched off while a line is added or edited, so a draft is never hidden.
function useProformaLineFilters(
  lines: ProformaLine[],
  proforma: Proforma | undefined,
  addingLine: boolean,
  editingLineId: number | null
) {
  const editing = addingLine || editingLineId !== null;
  const menus = useStockReportColumnMenus(
    lines,
    [...proformaLineColumns],
    JSON.stringify([proforma?.id, proforma?.companyId, editing]),
    "supplier-proforma-lines"
  );
  const head = (id: ProformaLineColumnId) =>
    editing ? proformaLineColumns.find((column) => column.id === id)?.label : menus.render(id, "desktop");
  return { editing, menus, shownLines: editing ? lines : menus.filteredRows, head };
}

function ProformaLineFilterControls({
  menus,
  editing,
}: {
  menus: ReturnType<typeof useStockReportColumnMenus<ProformaLine>>;
  editing: boolean;
}) {
  if (editing) return <p className="pb-2 text-xs text-muted-foreground">All lines are visible while editing.</p>;
  return <StockReportColumnControls menus={menus} />;
}

function ProformaLinesEmptyRow({ show, filtered }: { show: boolean; filtered: boolean }) {
  if (!show) return null;
  return (
    <TableRow>
      <TableCell colSpan={6} className="text-center text-muted-foreground text-sm py-8">
        {filtered ? "No lines match the column filters." : "No lines yet. Add lines manually or import from Excel."}
      </TableCell>
    </TableRow>
  );
}
