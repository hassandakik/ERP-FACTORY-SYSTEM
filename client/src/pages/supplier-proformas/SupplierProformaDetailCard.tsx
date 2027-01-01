import { StockReportColumnControls, useStockReportColumnMenus } from "@/pages/stock-ledger/stockReportColumnMenus";
// Extracted from ./SupplierProformas.tsx
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable } from "@/components/ui/data-table";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ExportButton } from "@/components/export/ReportExportMenu";
import { Plus, Upload, FileText } from "lucide-react";
import { NEW_LINE, type LineRow, proformaLineTableColumns } from "./proformaLineTableColumns";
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
  const rows: LineRow[] = addingLine ? [NEW_LINE, ...filters.shownLines] : filters.shownLines;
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
            <DataTable
              columns={proformaLineTableColumns({
                filters,
                recordChanges,
                addLineMutation,
                newLine,
                setNewLine,
                setAddingLine,
                editingLineId,
                editLineData,
                setEditLineData,
                updateLineMutation,
                setEditingLineId,
                startEdit,
                setPendingDelete,
                deleteLineMutation,
                totals: lines.length > 0 ? { qty: totalQty, amount: totalAmount } : undefined,
              })}
              rows={rows}
              rowKey={(line) => (line === NEW_LINE ? "new" : line.id)}
              rowProps={(line) => ({ "data-testid": line === NEW_LINE ? undefined : `row-line-${line.id}` })}
              emptyMessage={
                filters.menus.active ? t("supplier-proformas.noLinesMatchThe") : t("supplier-proformas.noLinesYetAdd")
              }
              footerWhenEmpty
            />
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
