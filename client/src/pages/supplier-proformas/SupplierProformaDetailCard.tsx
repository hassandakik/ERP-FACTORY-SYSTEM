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
import type { Dispatch, RefObject, SetStateAction } from "react";
import type { useSupplierProformasState } from "./useSupplierProformasState";
import type { UseMutationResult } from "@tanstack/react-query";
import type { ClientErrorLike } from "@/lib/clientError";
import { useProformaLineFilters } from "./useProformaLineFilters";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { supplierProformasCatalog } from "@/i18n/catalog/supplier-proformas";

/** Shown until a proforma is chosen. */
function NoProformaChosen() {
  const { t } = useModuleTranslation(supplierProformasCatalog);
  return (
    <Card>
      <CardContent className="flex items-center justify-center py-16">
        <div className="text-center text-muted-foreground">
          <FileText className="h-12 w-12 mx-auto mb-3 opacity-50" />
          <p className="text-sm">{t("supplier-proformas.selectAProformaFrom")}</p>
        </div>
      </CardContent>
    </Card>
  );
}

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
  const { t, tNode } = useModuleTranslation(supplierProformasCatalog);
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
              <Badge variant="secondary">{tNode("supplier-proformas.items", { count: lines.length })}</Badge>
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
                  {t("supplier-proformas.importExcel")}
                </Button>
              )}
              <ExportButton size="sm" onClick={() => void exportProformaExcel()} data-testid="button-export-excel" />
              {recordChanges.allowed && (
                <Button size="sm" onClick={() => setAddingLine(true)} data-testid="button-add-line">
                  <Plus className="me-1 h-3 w-3" />
                  {t("supplier-proformas.addLine")}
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
                  <TableHead className="text-end">{t("supplier-proformas.actions")}</TableHead>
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
                      <LineEditCells
                        {...{ editLineData, setEditLineData }}
                        saving={updateLineMutation.isPending}
                        onSave={() => updateLineMutation.mutate({ id: line.id, data: editLineData })}
                        onCancel={() => setEditingLineId(null)}
                      />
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
                      {t("supplier-proformas.total")}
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
        <NoProformaChosen />
      )}
    </div>
  );
}

function ProformaLineFilterControls({
  menus,
  editing,
}: {
  menus: ReturnType<typeof useStockReportColumnMenus<ProformaLine>>;
  editing: boolean;
}) {
  const { t } = useModuleTranslation(supplierProformasCatalog);
  if (editing)
    return <p className="pb-2 text-xs text-muted-foreground">{t("supplier-proformas.allLinesAreVisible")}</p>;
  return <StockReportColumnControls menus={menus} phoneBreakpoint="sm" />;
}

function ProformaLinesEmptyRow({ show, filtered }: { show: boolean; filtered: boolean }) {
  const { t } = useModuleTranslation(supplierProformasCatalog);
  if (!show) return null;
  return (
    <TableRow>
      <TableCell colSpan={6} className="text-center text-muted-foreground text-sm py-8">
        {filtered ? t("supplier-proformas.noLinesMatchThe") : t("supplier-proformas.noLinesYetAdd")}
      </TableCell>
    </TableRow>
  );
}

function LineEditCells({
  editLineData,
  setEditLineData,
  saving,
  onSave,
  onCancel,
}: Pick<Parameters<typeof SupplierProformaDetailCard>[0], "editLineData" | "setEditLineData"> & {
  saving: boolean;
  onSave: () => void;
  onCancel: () => void;
}) {
  const { t } = useModuleTranslation(supplierProformasCatalog);
  return (
    <>
      <TableCell>
        <Input
          aria-label={t("supplier-proformas.barcode")}
          value={editLineData.barcode}
          onChange={(e) => setEditLineData({ ...editLineData, barcode: e.target.value })}
          className="h-8 text-xs"
        />
      </TableCell>
      <TableCell>
        <Input
          aria-label={t("supplier-proformas.itemName")}
          value={editLineData.itemName}
          onChange={(e) => setEditLineData({ ...editLineData, itemName: e.target.value })}
          className="h-8 text-xs"
        />
      </TableCell>
      <TableCell>
        <NumericInput
          aria-label={t("supplier-proformas.qty")}
          value={editLineData.qty}
          onChange={(e) => setEditLineData({ ...editLineData, qty: e.target.value })}
          className="h-8 text-xs w-16 text-end"
        />
      </TableCell>
      <TableCell>
        <NumericInput
          step="0.01"
          aria-label="Price/Bale"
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
            aria-label={t("supplier-proformas.save")}
            size="icon"
            variant="ghost"
            onClick={onSave}
            disabled={saving}
          >
            <Save className="h-3 w-3" />
          </Button>
          <Button aria-label={t("supplier-proformas.cancel")} size="icon" variant="ghost" onClick={onCancel}>
            <X className="h-3 w-3" />
          </Button>
        </div>
      </TableCell>
    </>
  );
}
