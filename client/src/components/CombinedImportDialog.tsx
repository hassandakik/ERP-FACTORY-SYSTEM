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
import { FormDialog } from "@/components/form-dialog/FormDialog";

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
    form,
    tab,
    setTab,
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

  const opening = tab === "opening";
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t("combined-import.importData")}
      description={t("combined-import.chooseWhatYoudLike")}
      contentClassName="max-w-2xl"
      contentTestId="dialog-combined-import"
      form={form}
      resetValues={() => ({ ...form.getValues(), tab: "opening" as const, pricesFile: null, openingFile: null })}
      onSubmit={() => (opening ? handleImportOpening() : handleImportPrices())}
      confirmDiscard={false}
      submitKey="none"
      submit={{
        label: opening ? t("combined-import.importOpening") : t("combined-import.import"),
        pendingLabel: t("combined-import.importing"),
        disabled: opening ? !openingFile : !pricesFile,
        hidden: tab === "items",
        testId: opening ? "button-confirm-opening-import" : "button-confirm-prices-import",
      }}
      pending={isProcessing || isProcessingOpening}
      cancel={{
        hidden: tab === "items",
        testId: opening ? "button-cancel-opening-import" : "button-cancel-prices-import",
      }}
    >
      <Tabs value={tab} onValueChange={(value) => setTab(value as typeof tab)} className="w-full">
        <TabsList aria-label={t("combined-import.dialogSections")}>
          <TabsTrigger value="opening">{t("combined-import.openingStock")}</TabsTrigger>
          <TabsTrigger value="prices">{t("combined-import.prices")}</TabsTrigger>
          <TabsTrigger value="items">{t("combined-import.itemsNames")}</TabsTrigger>
        </TabsList>

        <TabsContent value="opening" className="space-y-4">
          <div className="space-y-4 mt-4">
            <Alert className="bg-brand-soft border-brand-soft-border">
              <Package className="h-4 w-4" />
              <AlertDescription>{t("combined-import.importOpeningStock")}</AlertDescription>
            </Alert>

            <div className="space-y-2">
              <label className="text-sm font-medium">{t("combined-import.file")}</label>
              <Input {...SPREADSHEET_FILE} onChange={handleOpeningFileChange} data-testid="input-import-opening-file" />
              <p className="text-xs text-muted-foreground">{t("combined-import.excelColumnsBarcodeQty")}</p>
            </div>

            <Button
              type="button"
              variant="outline"
              className="w-full gap-2"
              onClick={voidAsync(downloadOpeningTemplate)}
              data-testid="button-download-opening-template"
            >
              <Download className="h-4 w-4" />
              {t("combined-import.downloadTemplate")}
            </Button>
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
              type="button"
              variant="outline"
              className="w-full gap-2"
              onClick={voidAsync(downloadPricesTemplate)}
              data-testid="button-download-prices-template"
            >
              <Download className="h-4 w-4" />
              {t("combined-import.downloadTemplate")}
            </Button>
          </div>
        </TabsContent>

        <TabsContent value="items" className="space-y-4">
          <StockNameUpdateImport />
          <div className="p-4 bg-muted/50 rounded-md space-y-3">
            <p className="text-sm font-medium">{t("combined-import.needCreateBrandNew")}</p>
            <p className="text-sm text-muted-foreground">{t("combined-import.useDedicatedImport")}</p>
            <a href={newItemsImportHref}>
              <Button type="button" variant="outline" className="w-full" data-testid="button-go-to-import-items">
                {t("combined-import.goNewItemsImport")}
              </Button>
            </a>
          </div>
        </TabsContent>
      </Tabs>
    </FormDialog>
  );
}
