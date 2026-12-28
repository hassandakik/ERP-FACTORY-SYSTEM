import type { POImportContainer } from "./poImportShared";
import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
// Extracted from ./POImport.tsx to keep that module under the source-size cap.
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { LabelledInput } from "@/components/ui/labelled-input";
import { Label } from "@/components/ui/label";
import { FileSpreadsheet } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SupplierCombobox } from "./poImportShared";
import { useErpPOImportState } from "./useErpPOImportState";
import { getSheetImportCurrency } from "@shared/poImportCurrency";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { poimportCatalog, PoimportMessage, poimportText } from "@/i18n/catalog/poimport";

export function ErpPOImportCardSection({
  containerNumber,
  file,
  freightPaidBy,
  freightParentAccountId,
  handleFileChange,
  handleParse,
  importCurrency,
  importDate,
  isNativeZmw,
  lockedRate,
  parentFreightAccounts,
  parseMutation,
  preview,
  rateLoading,
  requiresImportCurrency,
  selectedContainer,
  selectedSupplier,
  setContainerNumber,
  setFreightPaidBy,
  setFreightParentAccountId,
  setImportCurrency,
  setImportDate,
  setSelectedSupplier,
  setValidationResult,
  suppliers,
  suppliersError,
  suppliersLoading,
}: Pick<
  ReturnType<typeof useErpPOImportState>,
  | "containerNumber"
  | "file"
  | "freightPaidBy"
  | "freightParentAccountId"
  | "handleFileChange"
  | "handleParse"
  | "importCurrency"
  | "importDate"
  | "isNativeZmw"
  | "lockedRate"
  | "parentFreightAccounts"
  | "parseMutation"
  | "preview"
  | "rateLoading"
  | "requiresImportCurrency"
  | "selectedContainer"
  | "selectedSupplier"
  | "setContainerNumber"
  | "setFreightPaidBy"
  | "setFreightParentAccountId"
  | "setImportCurrency"
  | "setImportDate"
  | "setSelectedSupplier"
  | "setValidationResult"
  | "suppliers"
  | "suppliersError"
  | "suppliersLoading"
>) {
  const { t, tNode } = useModuleTranslation(poimportCatalog);
  const renderSupplierCombobox = () => (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
      <div className="space-y-2">
        <Label htmlFor="supplier">{t("poimport.supplier")}</Label>
        <SupplierCombobox
          id="supplier"
          value={selectedSupplier}
          onValueChange={(supplierId) => {
            setSelectedSupplier(supplierId);
            setValidationResult(null);
          }}
          suppliers={suppliers}
          placeholder={t("poimport.selectSupplier")}
          testId="select-supplier"
          isLoading={suppliersLoading}
          hasError={suppliersError}
        />
        {suppliersError && <p className="text-sm text-destructive">{t("poimport.suppliersCouldNotBe")}</p>}
      </div>
      <LabelledInput
        label={t("poimport.containerNumber")}
        value={containerNumber}
        onChange={(e) => {
          setContainerNumber(e.target.value);
          setImportCurrency("");
          setValidationResult(null);
        }}
        placeholder={t("poimport.cntr001")}
        data-testid="input-container-number"
      />
      <LabelledInput
        label={t("poimport.importDate")}
        type="date"
        value={importDate}
        onChange={(e) => {
          setImportDate(e.target.value);
          setValidationResult(null);
        }}
        data-testid="input-import-date"
      />
      {requiresImportCurrency && (
        <div className="space-y-2">
          <Label htmlFor="import-currency">{t("poimport.invoiceCurrency")}</Label>
          <Select
            value={importCurrency}
            onValueChange={(value) => {
              setImportCurrency(value === "ZMW" ? "ZMW" : "USD");
              setValidationResult(null);
            }}
          >
            <SelectTrigger id="import-currency" data-testid="select-import-currency">
              <SelectValue placeholder={t("poimport.selectUsdOrZmw")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="USD">{t("poimport.usdInvoicePricesIn")}</SelectItem>
              <SelectItem value="ZMW">{t("poimport.zmwInvoicePricesIn")}</SelectItem>
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">
            {getSheetImportCurrency(selectedContainer?.items ?? []) === importCurrency && importCurrency
              ? t("poimport.invoiceCurrencyDetectedFrom")
              : t("poimport.appliesToEveryLine")}
          </p>
        </div>
      )}
      {renderZmwOptions(isNativeZmw, rateLoading, lockedRate)}
    </div>
  );
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("poimport.uploadPurchaseOrderExcel")}</CardTitle>
        <CardDescription>{t("poimport.threeStepProcessParse")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="file-upload">{t("poimport.step1SelectParse")}</Label>
          <div className="flex flex-col sm:flex-row gap-2">
            <Input
              id="file-upload"
              type="file"
              accept=".xlsx,.xls"
              onChange={handleFileChange}
              data-testid="input-file-upload"
            />
            <Button onClick={handleParse} disabled={!file || parseMutation.isPending} data-testid="button-parse">
              {parseMutation.isPending ? (
                t("poimport.parsing")
              ) : (
                <>
                  <FileSpreadsheet className="w-4 h-4 me-2" />
                  {t("poimport.parse")}
                </>
              )}
            </Button>
          </div>
          {file && <p className="text-sm text-muted-foreground">{tNode("poimport.selected", { name: file.name })}</p>}
        </div>
        {preview && (
          <div className="space-y-4">
            {selectedContainer &&
              (/^FD-/i.test(selectedContainer.containerNumber) ||
                selectedContainer.items.some((i) => /^FDPO-/i.test(i.poNumber))) && (
                <SelectedContainerNotice selectedContainer={selectedContainer} />
              )}
            <Label>{t("poimport.step2ConfigureImport")}</Label>
            {renderSupplierCombobox()}

            {Number(selectedContainer?.charges?.freight || 0) > 0 && parentFreightAccounts.length > 0 && (
              <div className="space-y-3 pt-1">
                <Label>{t("poimport.freightPaidBy")}</Label>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant={freightPaidBy === "supplier" ? "default" : "outline"}
                    onClick={() => {
                      setFreightPaidBy("supplier");
                      setFreightParentAccountId("");
                    }}
                    data-testid="button-freight-by-supplier"
                  >
                    {t("poimport.bySupplier")}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={freightPaidBy === "parent" ? "default" : "outline"}
                    onClick={() => setFreightPaidBy("parent")}
                    data-testid="button-freight-by-parent"
                  >
                    {t("poimport.parentCo")}
                  </Button>
                </div>
                {freightPaidBy === "parent" && (
                  <div className="space-y-1">
                    <Label>{t("poimport.parentFreightAccount")}</Label>
                    <UnifiedAccountPicker
                      options={parentFreightAccounts.map((account) => ({
                        value: String(account.id),
                        name: account.name,
                      }))}
                      value={freightParentAccountId}
                      onChange={setFreightParentAccountId}
                      placeholder={t("poimport.selectAccount")}
                      testId="select-freight-parent-account"
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function renderZmwOptions(isNativeZmw: boolean, rateLoading: boolean, lockedRate: string | undefined) {
  return (
    isNativeZmw && (
      <div className="space-y-2">
        <Label htmlFor="import-rate">
          <PoimportMessage k="poimport.historicalUsdZmwRate" />
        </Label>
        <Input
          id="import-rate"
          readOnly
          value={
            rateLoading
              ? poimportText("poimport.loadingApprovedRate")
              : lockedRate || poimportText("poimport.noApprovedRate")
          }
        />
        <p className="text-xs text-muted-foreground">
          <PoimportMessage
            k="poimport.originalInvoicePricesRemain"
            params={{
              value: !lockedRate && !rateLoading ? ` ${(<PoimportMessage k="poimport.anApprovedCompanyRate" />)}` : "",
            }}
          />
        </p>
      </div>
    )
  );
}

function SelectedContainerNotice({ selectedContainer }: { selectedContainer: POImportContainer }) {
  const { t } = useModuleTranslation(poimportCatalog);
  return (
    <div
      className="rounded-lg border border-blue-300 bg-blue-50/70 p-4 text-sm dark:border-blue-800 dark:bg-blue-950/20"
      data-testid="factory-trip-po-import-notice"
    >
      <p className="font-semibold">{t("poimport.factoryDispatchManualTruck")}</p>
      <p className="mt-1">
        {t("poimport.thisExcelFileRepresents")}{" "}
        {selectedContainer.supplierCode ? (
          <strong className="font-mono">{selectedContainer.supplierCode}</strong>
        ) : (
          t("poimport.shownInTheFile")
        )}{" "}
        {t("poimport.andValidateEveryArticle")}
      </p>
      <p className="mt-1 text-xs text-muted-foreground">{t("poimport.erpArticlesAreMatched")}</p>
    </div>
  );
}
