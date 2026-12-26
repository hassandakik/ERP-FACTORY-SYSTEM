import { formatNumber } from "@/lib/format";
import SpPOImport from "./SpPOImport";
import PropertiesIntercompanyPOImport from "./PropertiesIntercompanyPOImport";
import { PageHeader } from "@/components/PageHeader";
import { ErpListTable } from "@/erp-core";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useCompany } from "@/contexts/CompanyContext";
import { CheckCircle, XCircle, Download } from "lucide-react";

import { type POImportItem, type POImportContainer } from "./poImportShared";
import { ErpPOImportSection, useErpPOImportState } from "./useErpPOImportState";
import { ErpPOImportCardSection } from "./ErpPOImportCardSection";
import { OfflineReviewDraftControls } from "@/components/OfflineReviewDraftControls";
import { POPreviewHeader } from "./POPreviewHeader";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { poimportCatalog } from "@/i18n/catalog/poimport";

/** Items read from the file. */
function ImportPreviewRows({ container, priceSymbol }: { container: POImportContainer; priceSymbol: string }) {
  const { t } = useModuleTranslation(poimportCatalog);
  return (
    <TableBody>
      {container.items.map((item: POImportItem, itemIdx: number) => (
        <TableRow key={itemIdx}>
          <TableCell>{item.poNumber}</TableCell>
          <TableCell>{item.itemName || item.barcode || t("poimport.unmatchedItem")}</TableCell>
          <TableCell className="text-end">{formatNumber(Number(item.quantity))}</TableCell>
          <TableCell className="text-end">
            {priceSymbol}
            {formatNumber(Number(item.rate))}
          </TableCell>
          <TableCell className="text-end font-medium">
            {priceSymbol}
            {formatNumber(Number(item.lineTotal))}
          </TableCell>
        </TableRow>
      ))}
    </TableBody>
  );
}

function ErpPOImport() {
  const { t, tNode } = useModuleTranslation(poimportCatalog);
  const {
    containerNumber,
    file,
    freightPaidBy,
    freightParentAccountId,
    handleCancel,
    handleFileChange,
    handleImport,
    handleParse,
    handleValidate,
    hasValidationErrors,
    importCurrency,
    importDate,
    importMutation,
    isNativeZmw,
    isValidated,
    lockedRate,
    parentFreightAccounts,
    parseMutation,
    preview,
    priceSymbol,
    rateLoading,
    draftReview,
    requiresImportCurrency,
    selectedCompany,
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
    validateMutation,
    validationResult,
  } = useErpPOImportState();

  return (
    <div className="space-y-4">
      <PageHeader title={t("poimport.poImportExcel")}>
        <Button variant="outline" asChild data-testid="button-download-template">
          <a href="/api/po-import/template" download="po-import-template.xlsx">
            <Download className="w-4 h-4 me-2" />
            {t("poimport.downloadTemplate")}
          </a>
        </Button>
      </PageHeader>

      <OfflineReviewDraftControls
        {...draftReview.reviewDraft}
        disabled={
          parseMutation.isPending ||
          validateMutation.isPending ||
          importMutation.isPending ||
          draftReview.refreshStockItemsMutation.isPending
        }
      />

      <ErpPOImportCardSection
        containerNumber={containerNumber}
        file={file}
        freightPaidBy={freightPaidBy}
        freightParentAccountId={freightParentAccountId}
        handleFileChange={handleFileChange}
        handleParse={handleParse}
        importCurrency={importCurrency}
        importDate={importDate}
        isNativeZmw={isNativeZmw}
        lockedRate={lockedRate}
        parentFreightAccounts={parentFreightAccounts}
        parseMutation={parseMutation}
        preview={preview}
        rateLoading={rateLoading}
        requiresImportCurrency={requiresImportCurrency}
        selectedContainer={selectedContainer}
        selectedSupplier={selectedSupplier}
        setContainerNumber={setContainerNumber}
        setFreightPaidBy={setFreightPaidBy}
        setFreightParentAccountId={setFreightParentAccountId}
        setImportCurrency={setImportCurrency}
        setImportDate={setImportDate}
        setSelectedSupplier={setSelectedSupplier}
        setValidationResult={setValidationResult}
        suppliers={suppliers}
        suppliersError={suppliersError}
        suppliersLoading={suppliersLoading}
      />

      {preview && preview.preview.length > 0 && (
        <Card>
          <POPreviewHeader preview={preview} draftReview={draftReview} />
          <CardContent>
            {validationResult && hasValidationErrors && (
              <div className="mb-4 p-4 bg-destructive/10 border border-destructive rounded-md">
                <div className="flex items-start gap-2">
                  <XCircle className="w-5 h-5 text-destructive mt-0.5" />
                  <div>
                    <h3 className="font-semibold text-destructive">{t("poimport.validationErrorsFound")}</h3>
                    <ul className="mt-2 space-y-1 text-sm text-destructive">
                      {validationResult.errors.map((error: React.ReactNode, idx: number) => (
                        <li key={idx}>• {error}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            )}

            {validationResult && !hasValidationErrors && (
              <div className="mb-4 p-4 bg-success-soft border border-success rounded-md">
                <div className="flex items-start gap-2">
                  <CheckCircle className="w-5 h-5 text-success-soft-foreground mt-0.5" />
                  <div>
                    <h3 className="font-semibold text-success-soft-foreground">{t("poimport.validationPassed")}</h3>
                    <p className="mt-1 text-sm text-success-soft-foreground">
                      {t("poimport.allItemsValidatedSuccessfully")}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {preview.preview.map((container: POImportContainer, idx: number) => (
              <div key={idx} className="space-y-4 mb-6">
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-semibold">
                    {tNode("poimport.container", { containerNumber: container.containerNumber })}
                  </h3>
                  <div className="flex gap-4 text-sm">
                    <span className="text-muted-foreground">
                      {tNode("poimport.items", { itemsCount: container.itemsCount })}
                    </span>
                    <span className="text-muted-foreground">
                      {tNode("poimport.poS", { posCount: container.posCount })}
                    </span>
                  </div>
                </div>
                <div className="rounded-md border">
                  <ErpListTable
                    pageKey="po-import-preview"
                    companyId={selectedCompany?.id}
                    showDensityControl={false}
                    scrollLabel={t("poimport.poImportPreview")}
                  >
                    <TableHeader className="sticky top-0 z-30 bg-background">
                      <TableRow>
                        <TableHead>{t("poimport.poNumber")}</TableHead>
                        <TableHead>{t("poimport.itemName")}</TableHead>
                        <TableHead className="text-end">{t("poimport.quantity")}</TableHead>
                        <TableHead className="text-end">{t("poimport.rate")}</TableHead>
                        <TableHead className="text-end">{t("poimport.lineTotal")}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <ImportPreviewRows container={container} priceSymbol={priceSymbol} />
                  </ErpListTable>
                </div>

                <div className="grid grid-cols-2 md:grid-cols-3 gap-4 p-4 bg-muted rounded-md">
                  <div>
                    <p className="text-sm text-muted-foreground">{t("poimport.itemsTotal")}</p>
                    <p className="text-lg font-semibold">
                      {priceSymbol}
                      {formatNumber(Number(container.itemsTotal))}
                    </p>
                  </div>
                  {Number(container.charges.freight) > 0 && (
                    <div>
                      <p className="text-sm text-muted-foreground">{t("poimport.freight")}</p>
                      <p className="text-lg font-semibold">
                        {priceSymbol}
                        {formatNumber(Number(container.charges.freight))}
                      </p>
                    </div>
                  )}
                  {Number(container.charges.surcharge) > 0 && (
                    <div>
                      <p className="text-sm text-muted-foreground">{t("poimport.surcharge")}</p>
                      <p className="text-lg font-semibold">
                        {priceSymbol}
                        {formatNumber(Number(container.charges.surcharge))}
                      </p>
                    </div>
                  )}
                  {Number(container.charges.fumigation) > 0 && (
                    <div>
                      <p className="text-sm text-muted-foreground">{t("poimport.fumigation")}</p>
                      <p className="text-lg font-semibold">
                        {priceSymbol}
                        {formatNumber(Number(container.charges.fumigation))}
                      </p>
                    </div>
                  )}
                  {Number(container.charges.discount) > 0 && (
                    <div>
                      <p className="text-sm text-muted-foreground">{t("poimport.discount")}</p>
                      <p className="text-lg font-semibold text-destructive-soft-foreground">
                        -{priceSymbol}
                        {formatNumber(Number(container.charges.discount))}
                      </p>
                    </div>
                  )}
                  {Number(container.charges.documentCharges) > 0 && (
                    <div>
                      <p className="text-sm text-muted-foreground">{t("poimport.documentCharges")}</p>
                      <p className="text-lg font-semibold">
                        {priceSymbol}
                        {formatNumber(Number(container.charges.documentCharges))}
                      </p>
                    </div>
                  )}
                  <div className="col-span-full border-t pt-2">
                    <p className="text-sm text-muted-foreground">{t("poimport.grandTotal")}</p>
                    <p className="text-xl font-bold">
                      {priceSymbol}
                      {formatNumber(Number(container.grandTotal))}
                    </p>
                  </div>
                </div>
              </div>
            ))}

            <ErpPOImportSection
              containerNumber={containerNumber}
              handleCancel={handleCancel}
              handleImport={handleImport}
              handleValidate={handleValidate}
              hasValidationErrors={hasValidationErrors}
              importCurrency={importCurrency}
              importMutation={importMutation}
              isValidated={isValidated}
              requiresImportCurrency={requiresImportCurrency}
              selectedSupplier={selectedSupplier}
              suppliersError={suppliersError}
              suppliersLoading={suppliersLoading}
              validateMutation={validateMutation}
            />
          </CardContent>
        </Card>
      )}
    </div>
  );
}

// Keep ERP and Supplier Payable routes identical from the user perspective,
// while keeping their separate accounting and import endpoints.
export default function POImport() {
  const { selectedCompany } = useCompany();
  if (selectedCompany?.companyType === "properties") return <PropertiesIntercompanyPOImport />;
  return selectedCompany?.companyType === "supplier_partner" ? <SpPOImport /> : <ErpPOImport />;
}
