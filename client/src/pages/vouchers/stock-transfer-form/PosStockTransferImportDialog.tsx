import { ErrorText } from "@/components/error-help/ErrorText";
import { useState } from "react";
import { Download, FileSpreadsheet, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { downloadBlob } from "@/lib/downloadBlob";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { parsePosTransferImportFile } from "./posTransferExcelImport";
import { useCompany } from "@/contexts/CompanyContext";
import type { StockTransferFormModel } from "./useStockTransferFormModel";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog } from "@/i18n/catalog/vouchers";

export function PosStockTransferImportDialog({ model }: { model: StockTransferFormModel }) {
  const { t, tNode } = useModuleTranslation(vouchersCatalog);
  const { selectedCompany } = useCompany();
  const [file, setFile] = useState<File | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const source = model.locations.find((location) => location.id === model.lines.posSelectedSourceId);

  const setOpen = (open: boolean) => {
    if (loading) return;
    model.setPosImportDialogOpen(open);
    if (!open) {
      setFile(null);
      setErrors([]);
    }
  };

  const downloadTemplate = () => {
    // CSV opens normally in Excel, and needs no privileged server import endpoint.
    const csv = "Item Code,Quantity\r\n";
    downloadBlob(new Blob([csv], { type: "text/csv;charset=utf-8" }), "POS_Stock_Transfer_Import_Template.csv");
  };

  const loadRows = async () => {
    if (!file || !source || loading) return;
    setLoading(true);
    setErrors([]);
    try {
      const result = await parsePosTransferImportFile(
        file,
        model.stockItems,
        model.lookup.transferInventory,
        source.id,
        source.name,
        selectedCompany?.role
      );
      if (result.errors.length) {
        setErrors(result.errors);
        return;
      }
      model.lines.replaceTransfer(result.entries);
      model.lines.stockTransferForm.clearErrors("entries");
      model.toast({
        title: t("vouchers.itemsLoaded"),
        description: t("vouchers.stockItemSLoaded", { count: String(result.entries.length) }),
      });
      setOpenAfterLoad();
    } catch (error) {
      setErrors([error instanceof Error ? error.message : "Could not read this spreadsheet."]);
    } finally {
      setLoading(false);
    }
  };

  const setOpenAfterLoad = () => {
    model.setPosImportDialogOpen(false);
    setFile(null);
    setErrors([]);
  };

  return (
    <Dialog open={model.posImportDialogOpen} onOpenChange={setOpen}>
      <DialogContent className="w-[95vw] sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Upload className="h-5 w-5" /> {t("vouchers.importStockTransfer")}
          </DialogTitle>
          <DialogDescription>{t("vouchers.importExcelOrCsv")}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <p className="text-sm">
            {tNode("vouchers.from", { name: <strong>{source?.name || t("vouchers.selectASourceLocation")}</strong> })}
          </p>
          <div className="space-y-2">
            <label htmlFor="pos-transfer-import-file" className="text-sm font-medium">
              {t("vouchers.excelCsvFile")}
            </label>
            <Input
              id="pos-transfer-import-file"
              type="file"
              accept=".xlsx,.csv"
              onChange={(event) => {
                setFile(event.target.files?.[0] || null);
                setErrors([]);
              }}
              data-testid="input-pos-transfer-import-file"
            />
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={downloadTemplate}
            data-testid="button-pos-transfer-import-template"
          >
            <Download className="h-4 w-4 me-2" /> {t("vouchers.downloadTemplate")}
          </Button>
          {model.lines.transferEntries.some((entry) => entry.stockItemId > 0) && (
            <p className="text-sm text-warning-soft-foreground">{t("vouchers.loadingTheSpreadsheetWill")}</p>
          )}
          {errors.length > 0 && (
            <ErrorText
              role="alert"
              className="max-h-48 overflow-y-auto text-sm text-destructive space-y-1"
              data-testid="pos-transfer-import-errors"
            >
              {errors.map((error, index) => (
                <p key={index}>{error}</p>
              ))}
              <p>{t("vouchers.correctTheSpreadsheetAnd")}</p>
            </ErrorText>
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={loading}>
            {t("vouchers.cancel")}
          </Button>
          <Button
            type="button"
            onClick={voidAsync(loadRows)}
            disabled={!file || !source || loading}
            data-testid="button-pos-transfer-load-items"
          >
            <FileSpreadsheet className="h-4 w-4 me-2" />
            {loading ? t("vouchers.reading") : t("vouchers.loadItemsIntoTransfer")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
