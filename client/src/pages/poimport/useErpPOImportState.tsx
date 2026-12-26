// Extracted from ./POImport.tsx to keep that module under the source-size cap.
import { Button } from "@/components/ui/button";
import { CheckCircle, FileSpreadsheet, Upload } from "lucide-react";
import { useErpPOImportData } from "./useErpPOImportData";
import { useErpPOImportActions } from "./useErpPOImportActions";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { poimportCatalog } from "@/i18n/catalog/poimport";

export function useErpPOImportState() {
  const {
    containerNumber,
    file,
    freightPaidBy,
    freightParentAccountId,
    importCurrency,
    importDate,
    importMutation,
    parentFreightAccounts,
    parseMutation,
    preview,
    reviewDraft,
    refreshInFlight,
    refreshStockItemsMutation,
    requiresImportCurrency,
    selectedCompany,
    selectedSupplier,
    setContainerNumber,
    setFile,
    setFreightPaidBy,
    setFreightParentAccountId,
    setImportCurrency,
    setImportDate,
    setPreview,
    setSelectedSupplier,
    setValidatedAgainstStockItemsAt,
    setValidationResult,
    stockItemsUpdatedAt,
    supplierDirectory: { suppliers, suppliersError, suppliersLoading },
    toast,
    validateMutation,
    validatedAgainstStockItemsAt,
    validationResult,
  } = useErpPOImportData();
  const {
    handleCancel,
    handleFileChange,
    handleImport,
    handleParse,
    handleValidate,
    hasValidationErrors,
    isNativeZmw,
    isValidated,
    lockedRate,
    priceSymbol,
    rateLoading,
    refreshStockItems,
    selectedContainer,
  } = useErpPOImportActions({
    containerNumber,
    file,
    freightPaidBy,
    freightParentAccountId,
    importCurrency,
    importDate,
    importMutation,
    parseMutation,
    preview,
    refreshInFlight,
    refreshStockItemsMutation,
    requiresImportCurrency,
    selectedCompany,
    selectedSupplier,
    setContainerNumber,
    setFile,
    setFreightPaidBy,
    setFreightParentAccountId,
    setPreview,
    setSelectedSupplier,
    setValidatedAgainstStockItemsAt,
    setValidationResult,
    stockItemsUpdatedAt,
    toast,
    validateMutation,
    validatedAgainstStockItemsAt,
    validationResult,
  });
  return {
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
    draftReview: { reviewDraft, refreshStockItems, refreshStockItemsMutation },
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
  };
}
/** Leaves the import. */
function CancelImportButton({ handleCancel }: { handleCancel: () => void }) {
  const { t } = useModuleTranslation(poimportCatalog);
  return (
    <Button variant="outline" onClick={handleCancel} data-testid="button-cancel">
      {t("poimport.cancel")}
    </Button>
  );
}

export function ErpPOImportSection({
  containerNumber,
  handleCancel,
  handleImport,
  handleValidate,
  hasValidationErrors,
  importCurrency,
  importMutation,
  isValidated,
  requiresImportCurrency,
  selectedSupplier,
  suppliersError,
  suppliersLoading,
  validateMutation,
}: Pick<
  ReturnType<typeof useErpPOImportState>,
  | "containerNumber"
  | "handleCancel"
  | "handleImport"
  | "handleValidate"
  | "hasValidationErrors"
  | "importCurrency"
  | "importMutation"
  | "isValidated"
  | "requiresImportCurrency"
  | "selectedSupplier"
  | "suppliersError"
  | "suppliersLoading"
  | "validateMutation"
>) {
  const { t } = useModuleTranslation(poimportCatalog);
  const resolveDisabled = () =>
    validateMutation.isPending ||
    suppliersLoading ||
    suppliersError ||
    !selectedSupplier ||
    !containerNumber ||
    (requiresImportCurrency && !importCurrency);
  return (
    <div className="flex flex-wrap gap-2 justify-end mt-4">
      <CancelImportButton handleCancel={handleCancel} />
      <Button
        onClick={handleValidate}
        disabled={resolveDisabled()}
        variant={isValidated && !hasValidationErrors ? "secondary" : "default"}
        data-testid="button-validate"
      >
        {validateMutation.isPending ? (
          t("poimport.validating")
        ) : (
          <>
            {isValidated && !hasValidationErrors ? (
              <CheckCircle className="w-4 h-4 me-2" />
            ) : (
              <FileSpreadsheet className="w-4 h-4 me-2" />
            )}
            {isValidated ? t("poimport.reValidate") : t("poimport.validate")}
          </>
        )}
      </Button>
      <Button
        onClick={handleImport}
        disabled={importMutation.isPending || !isValidated || hasValidationErrors}
        data-testid="button-import"
      >
        {importMutation.isPending ? (
          t("poimport.importing")
        ) : (
          <>
            <Upload className="w-4 h-4 me-2" />
            {t("poimport.import")}
          </>
        )}
      </Button>
    </div>
  );
}
