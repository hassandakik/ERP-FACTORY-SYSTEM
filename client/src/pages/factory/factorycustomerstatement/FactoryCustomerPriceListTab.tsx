import { ErrorText } from "@/components/error-help/ErrorText";
// Extracted from ./FactoryCustomerStatementSection.tsx
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Download, Save, Upload } from "lucide-react";
import { LEGACY_PRICE_DESTINATION } from "./statementHelpers";
import { useFactoryCustomerStatementState } from "./useFactoryCustomerStatementState";
import { SelectContent, SelectItem, SelectTrigger, SelectValue, Select } from "@/components/ui/select";
import { labelled } from "../shared/factoryA11yProps";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";
export function FactoryCustomerPriceListTab({
  addPriceDestination,
  deletePriceMutation,
  fileInputRef,
  handleExcelUpload,
  handlePriceListTemplateDownload,
  handleSavePrices,
  hasPriceEdits,
  newDestination,
  priceDestination,
  priceDestinationsQuery,
  recordChanges,
  savePricesMutation,
  selectPriceDestination,
  setNewDestination,
}: Pick<
  ReturnType<typeof useFactoryCustomerStatementState>,
  | "addPriceDestination"
  | "deletePriceMutation"
  | "fileInputRef"
  | "handleExcelUpload"
  | "handlePriceListTemplateDownload"
  | "handleSavePrices"
  | "hasPriceEdits"
  | "newDestination"
  | "priceDestination"
  | "priceDestinationsQuery"
  | "recordChanges"
  | "savePricesMutation"
  | "selectPriceDestination"
  | "setNewDestination"
>) {
  const { t, tNode } = useModuleTranslation(factorySalesCatalog);
  const renderDownload = () => (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        variant="outline"
        size="sm"
        onClick={voidAsync(handlePriceListTemplateDownload)}
        data-testid="button-download-pricelist-template"
      >
        <Download className="h-4 w-4 me-2" /> {t("factory-sales.downloadTemplate2")}
      </Button>
      {recordChanges.allowed && (
        <>
          <input
            type="file"
            accept=".xlsx,.xls,.csv"
            ref={fileInputRef}
            onChange={handleExcelUpload}
            className="hidden"
            {...labelled(t("factory-sales.uploadExcel"), "input-upload-pricelist")}
          />
          <Button
            variant="outline"
            size="sm"
            onClick={() => fileInputRef.current?.click()}
            disabled={!priceDestination || savePricesMutation.isPending || deletePriceMutation.isPending}
            data-testid="button-upload-excel-pricelist"
          >
            <Upload className="h-4 w-4 me-2" /> {t("factory-sales.uploadExcel")}
          </Button>
        </>
      )}
      {recordChanges.allowed && hasPriceEdits && (
        <Button
          size="sm"
          onClick={handleSavePrices}
          disabled={!priceDestination || savePricesMutation.isPending || deletePriceMutation.isPending}
          data-testid="button-save-pricelist"
        >
          <Save className="h-4 w-4 me-2" />
          {savePricesMutation.isPending ? t("factory-sales.saving") : t("factory-sales.save")}
        </Button>
      )}
    </div>
  );
  return (
    <div className="mb-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold">{t("factory-sales.savedAgreedPricesBy")}</p>
          <p className="text-xs text-muted-foreground">{t("factory-sales.newProformasUseOnly")}</p>
        </div>
        {renderDownload()}
      </div>
      <div className="flex flex-wrap items-end gap-3 rounded-xl border bg-muted/20 p-3">
        <div className="min-w-[200px] flex-1 sm:max-w-[320px]">
          <label htmlFor="customer-price-destination" className="mb-1 block text-xs font-semibold">
            {t("factory-sales.priceListDestination")}
          </label>
          <Select
            value={priceDestination}
            onValueChange={(v) => void selectPriceDestination(v)}
            disabled={savePricesMutation.isPending || deletePriceMutation.isPending}
          >
            <SelectTrigger
              id="customer-price-destination"
              data-testid="select-price-destination"
              className="h-9 w-full"
            >
              <SelectValue placeholder={t("factory-sales.selectDestination")} />
            </SelectTrigger>
            <SelectContent>
              {(priceDestinationsQuery.data ?? []).map((destination) => (
                <SelectItem key={destination} value={destination}>
                  {destination}
                </SelectItem>
              ))}
              {resolvePriceDestination(priceDestination, priceDestinationsQuery)}
              <SelectItem value={LEGACY_PRICE_DESTINATION}>{t("factory-sales.legacyUnassignedOldPrices")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {recordChanges.allowed && (
          <div className="flex min-w-[220px] flex-1 items-end gap-2">
            <div className="flex-1">
              <label htmlFor="customer-new-price-destination" className="mb-1 block text-xs font-semibold">
                {t("factory-sales.addAnotherDestination")}
              </label>
              <Input
                id="customer-new-price-destination"
                data-testid="input-new-price-destination"
                value={newDestination}
                onChange={(e) => setNewDestination(e.target.value)}
                placeholder={t("factory-sales.eGLShi2")}
                maxLength={120}
                disabled={savePricesMutation.isPending || deletePriceMutation.isPending}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addPriceDestination();
                  }
                }}
              />
            </div>
            <Button
              size="sm"
              variant="outline"
              data-testid="button-add-price-destination"
              onClick={addPriceDestination}
              disabled={!newDestination.trim() || savePricesMutation.isPending || deletePriceMutation.isPending}
            >
              {t("factory-sales.use")}
            </Button>
          </div>
        )}
        {priceDestinationsQuery.isError && (
          <ErrorText role="alert" className="w-full text-xs text-destructive">
            {t("factory-sales.failedToLoadCustomer")}
          </ErrorText>
        )}
        {priceDestination === LEGACY_PRICE_DESTINATION ? (
          <p className="w-full text-xs text-warning-soft-foreground">{t("factory-sales.olderCustomerWidePrices")}</p>
        ) : priceDestination ? (
          <p className="w-full text-xs text-muted-foreground">
            {tNode("factory-sales.onlyPricesWillChange", { priceDestination })}
          </p>
        ) : null}
      </div>
    </div>
  );
}

function resolvePriceDestination(
  priceDestination: string,
  priceDestinationsQuery: import("@tanstack/react-query").UseQueryResult<string[], Error>
) {
  return (
    priceDestination &&
    priceDestination !== LEGACY_PRICE_DESTINATION &&
    !(priceDestinationsQuery.data ?? []).includes(priceDestination) && (
      <SelectItem value={priceDestination}>{priceDestination}</SelectItem>
    )
  );
}
