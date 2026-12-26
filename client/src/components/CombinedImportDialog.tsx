import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Download, Package } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { StockNameUpdateImport } from "@/components/StockNameUpdateImport";
import { useCombinedImportDialogState, type CombinedImportDialogProps } from "./useCombinedImportDialogState";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { combinedImportText, combinedImportCatalog } from "@/i18n/catalog/combined-import";

const SPREADSHEET_FILE = {
  type: "file",
  accept: ".xlsx,.xls,.csv",
  get "aria-label"() {
    return combinedImportText("combined-import.file");
  },
} as const;

export function CombinedImportDialog({ open, onOpenChange }: CombinedImportDialogProps) {
  const { t } = useModuleTranslation(combinedImportCatalog);
  const {
    pricesFile,
    openingFile,
    selectedLocation,
    setSelectedLocation,
    isProcessing,
    isProcessingOpening,
    newItemsImportHref,
    locations,
    downloadPricesTemplate,
    handlePricesFileChange,
    handleImportPrices,
    downloadOpeningTemplate,
    handleOpeningFileChange,
    handleImportOpening,
  } = useCombinedImportDialogState({ onOpenChange });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl" data-testid="dialog-combined-import">
        <DialogHeader>
          <DialogTitle>{t("combined-import.importData")}</DialogTitle>
          <DialogDescription>{t("combined-import.chooseWhatYoudLike")}</DialogDescription>
        </DialogHeader>

        <Tabs defaultValue="opening" className="w-full">
          <TabsList aria-label={t("combined-import.dialogSections")}>
            <TabsTrigger value="opening">{t("combined-import.openingStock")}</TabsTrigger>
            <TabsTrigger value="prices">{t("combined-import.prices")}</TabsTrigger>
            <TabsTrigger value="items">{t("combined-import.itemsNames")}</TabsTrigger>
          </TabsList>

          <TabsContent value="opening" className="space-y-4">
            <div className="space-y-4 mt-4">
              <Alert className="bg-blue-50 dark:bg-blue-950 border-blue-200 dark:border-blue-800">
                <Package className="h-4 w-4" />
                <AlertDescription>{t("combined-import.importOpeningStock")}</AlertDescription>
              </Alert>

              <div className="space-y-2">
                <label className="text-sm font-medium">{t("combined-import.file")}</label>
                <Input
                  {...SPREADSHEET_FILE}
                  onChange={handleOpeningFileChange}
                  data-testid="input-import-opening-file"
                />
                <p className="text-xs text-muted-foreground">{t("combined-import.excelColumnsBarcodeQty")}</p>
              </div>

              <Button
                variant="outline"
                className="w-full gap-2"
                onClick={voidAsync(downloadOpeningTemplate)}
                data-testid="button-download-opening-template"
              >
                <Download className="h-4 w-4" />
                {t("combined-import.downloadTemplate")}
              </Button>

              <div className="flex justify-end gap-2">
                <Button
                  variant="outline"
                  onClick={() => onOpenChange(false)}
                  data-testid="button-cancel-opening-import"
                >
                  {t("combined-import.cancel")}
                </Button>
                <Button
                  onClick={voidAsync(handleImportOpening)}
                  disabled={!openingFile || isProcessingOpening}
                  data-testid="button-confirm-opening-import"
                >
                  {isProcessingOpening ? t("combined-import.importing") : t("combined-import.importOpening")}
                </Button>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="prices" className="space-y-4">
            <div className="space-y-4 mt-4">
              <div className="space-y-2">
                <label className="text-sm font-medium">{t("combined-import.location")}</label>
                <Select value={selectedLocation} onValueChange={setSelectedLocation}>
                  <SelectTrigger aria-label={t("combined-import.location")} data-testid="select-location-import">
                    <SelectValue placeholder={t("combined-import.selectLocation")} />
                  </SelectTrigger>
                  <SelectContent>
                    {locations.map((location) => (
                      <SelectItem key={location.id} value={location.id.toString()}>
                        {location.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">{t("combined-import.pricesApplied")}</p>
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium">{t("combined-import.file")}</label>
                <Input {...SPREADSHEET_FILE} onChange={handlePricesFileChange} data-testid="input-import-prices-file" />
                <p className="text-xs text-muted-foreground">{t("combined-import.excelColumnsBarcode")}</p>
              </div>

              <Button
                variant="outline"
                className="w-full gap-2"
                onClick={voidAsync(downloadPricesTemplate)}
                data-testid="button-download-prices-template"
              >
                <Download className="h-4 w-4" />
                {t("combined-import.downloadTemplate")}
              </Button>

              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => onOpenChange(false)} data-testid="button-cancel-prices-import">
                  {t("combined-import.cancel")}
                </Button>
                <Button
                  onClick={voidAsync(handleImportPrices)}
                  disabled={!pricesFile || isProcessing}
                  data-testid="button-confirm-prices-import"
                >
                  {isProcessing ? t("combined-import.importing") : t("combined-import.import")}
                </Button>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="items" className="space-y-4">
            <StockNameUpdateImport />
            <div className="p-4 bg-muted/50 rounded-md space-y-3">
              <p className="text-sm font-medium">{t("combined-import.needCreateBrandNew")}</p>
              <p className="text-sm text-muted-foreground">{t("combined-import.useDedicatedImport")}</p>
              <a href={newItemsImportHref}>
                <Button variant="outline" className="w-full" data-testid="button-go-to-import-items">
                  {t("combined-import.goNewItemsImport")}
                </Button>
              </a>
            </div>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
