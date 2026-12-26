// Extracted from ./POImport.tsx to keep that module under the source-size cap.
import { useCallback, useEffect } from "react";
import { draftStorageKey } from "./poImportShared";
import { useErpPOImportData } from "./useErpPOImportData";
import { useErpPOImportParsing } from "./useErpPOImportParsing";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { poimportCatalog } from "@/i18n/catalog/poimport";

/** What to say for each field that must be filled first, in the order the form asks for them. */
const REQUIRED_IMPORT_FIELDS = [
  ["currency", "poimport.invoiceCurrencyRequired", "poimport.chooseWhetherThisPurchase"],
  ["rate", "poimport.historicalRateRequired", "poimport.approveTheUsdZmw"],
  ["company", "poimport.companyRequired", "poimport.pleaseSelectACompany"],
  ["supplier", "poimport.supplierRequired", "poimport.pleaseSelectASupplier"],
  ["containerNumber", "poimport.containerNumberRequired", "poimport.pleaseEnterAContainer"],
  ["preview", "poimport.noPreviewData", "poimport.pleaseParseTheFile"],
] as const;

function missingImportField(missing: Record<(typeof REQUIRED_IMPORT_FIELDS)[number][0], boolean>) {
  const field = REQUIRED_IMPORT_FIELDS.find(([name]) => missing[name]);
  return field ? ([field[1], field[2]] as const) : null;
}

export function useErpPOImportActions({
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
}: Pick<
  Awaited<ReturnType<typeof useErpPOImportData>>,
  | "containerNumber"
  | "file"
  | "freightPaidBy"
  | "freightParentAccountId"
  | "importCurrency"
  | "importDate"
  | "importMutation"
  | "parseMutation"
  | "preview"
  | "refreshInFlight"
  | "refreshStockItemsMutation"
  | "requiresImportCurrency"
  | "selectedCompany"
  | "selectedSupplier"
  | "setContainerNumber"
  | "setFile"
  | "setFreightPaidBy"
  | "setFreightParentAccountId"
  | "setPreview"
  | "setSelectedSupplier"
  | "setValidatedAgainstStockItemsAt"
  | "setValidationResult"
  | "stockItemsUpdatedAt"
  | "toast"
  | "validateMutation"
  | "validatedAgainstStockItemsAt"
  | "validationResult"
>) {
  const { t } = useModuleTranslation(poimportCatalog);
  const {
    handleFileChange,
    handleParse,
    selectedContainer,
    isNativeZmw,
    priceSymbol,
    rateLoading,
    lockedRate,
    hasValidationErrors,
    isValidated,
    buildPayload,
    refreshStockItemsMutate,
  } = useErpPOImportParsing({
    containerNumber,
    file,
    freightPaidBy,
    freightParentAccountId,
    importCurrency,
    importDate,
    parseMutation,
    preview,
    refreshStockItemsMutation,
    requiresImportCurrency,
    selectedCompany,
    selectedSupplier,
    setFile,
    setPreview,
    setValidationResult,
    toast,
    validationResult,
  });
  const refreshStockItems = useCallback(() => {
    if (!preview || refreshInFlight.current) return;
    refreshInFlight.current = true;
    refreshStockItemsMutate(buildPayload());
  }, [preview, refreshStockItemsMutate, buildPayload, refreshInFlight]);

  const hasUnresolvedItems = Boolean(
    preview?.preview.some((container) => container.items.some((item) => !item.stockItemId || !item.itemName))
  );

  // A stock item may have been added by a different tab, where React Query
  // invalidation in this tab is not delivered. Recheck on return to the tab.
  useEffect(() => {
    if (!hasUnresolvedItems) return;
    const onReturn = () => {
      if (!document.hidden) refreshStockItems();
    };
    window.addEventListener("focus", onReturn);
    document.addEventListener("visibilitychange", onReturn);
    return () => {
      window.removeEventListener("focus", onReturn);
      document.removeEventListener("visibilitychange", onReturn);
    };
  }, [hasUnresolvedItems, refreshStockItems]);

  // StockItemCreateDialog invalidates this key when an item is saved within
  // the current tab. Handle that signal even before the user first validates.
  useEffect(() => {
    if (
      !preview ||
      !hasUnresolvedItems ||
      !stockItemsUpdatedAt ||
      stockItemsUpdatedAt <= validatedAgainstStockItemsAt
    ) {
      return;
    }
    setValidatedAgainstStockItemsAt(stockItemsUpdatedAt);
    refreshStockItems();
  }, [
    preview,
    hasUnresolvedItems,
    stockItemsUpdatedAt,
    validatedAgainstStockItemsAt,
    refreshStockItems,
    setValidatedAgainstStockItemsAt,
  ]);

  const checkRequiredFields = () => {
    const missing = missingImportField({
      currency: requiresImportCurrency && !importCurrency,
      rate: isNativeZmw && !lockedRate,
      company: !selectedCompany?.id,
      supplier: !selectedSupplier,
      containerNumber: !containerNumber,
      preview: !preview,
    });
    if (missing) toast({ title: t(missing[0]), description: t(missing[1]), variant: "destructive" });
    return !missing;
  };

  const handleValidate = () => {
    if (!checkRequiredFields()) return;
    setValidatedAgainstStockItemsAt(stockItemsUpdatedAt);
    validateMutation.mutate(buildPayload());
  };

  const handleImport = () => {
    if (!checkRequiredFields()) return;
    if (!isValidated) {
      toast({
        title: t("poimport.validationRequired"),
        description: t("poimport.pleaseValidateTheData"),
        variant: "destructive",
      });
      return;
    }
    if (hasValidationErrors) {
      toast({
        title: t("poimport.validationErrorsPresent"),
        description: t("poimport.pleaseFixValidationErrors"),
        variant: "destructive",
      });
      return;
    }
    if (freightPaidBy === "parent" && Number(selectedContainer?.charges?.freight || 0) > 0 && !freightParentAccountId) {
      toast({
        title: t("poimport.parentFreightAccountRequired"),
        description: t("poimport.pleaseSelectAParent"),
        variant: "destructive",
      });
      return;
    }
    importMutation.mutate(buildPayload());
  };

  const handleCancel = () => {
    if (selectedCompany?.id) {
      try {
        window.sessionStorage.removeItem(draftStorageKey(selectedCompany.id));
      } catch {
        // In-memory cancellation still succeeds.
      }
    }
    setFile(null);
    setPreview(null);
    setValidationResult(null);
    setContainerNumber("");
    setSelectedSupplier("");
    setFreightPaidBy("supplier");
    setFreightParentAccountId("");
  };
  return {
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
  };
}
