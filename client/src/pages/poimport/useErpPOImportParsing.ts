// Extracted from ./useErpPOImportActions.ts
import { defined } from "@shared/defined";
import { useCallback, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { draftStorageKey, type POImportContainer, priceTextIn } from "./poImportShared";
import { useErpPOImportData } from "./useErpPOImportData";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { poimportCatalog, poimportText } from "@/i18n/catalog/poimport";

export function useErpPOImportParsing({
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
}: Pick<
  Awaited<ReturnType<typeof useErpPOImportData>>,
  | "containerNumber"
  | "file"
  | "freightPaidBy"
  | "freightParentAccountId"
  | "importCurrency"
  | "importDate"
  | "parseMutation"
  | "preview"
  | "refreshStockItemsMutation"
  | "requiresImportCurrency"
  | "selectedCompany"
  | "selectedSupplier"
  | "setFile"
  | "setPreview"
  | "setValidationResult"
  | "toast"
  | "validationResult"
>) {
  const { t } = useModuleTranslation(poimportCatalog);
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (selectedFile) {
      setFile(selectedFile);
      // Safari will not fire a second change event for the same Excel file
      // unless the native file input is reset. The File object is retained
      // independently in React state, including while parsing asynchronously.
      e.currentTarget.value = "";
      setPreview(null);
      setValidationResult(null);
      if (selectedCompany?.id) {
        try {
          window.sessionStorage.removeItem(draftStorageKey(selectedCompany.id));
        } catch {
          // Continue parsing if session storage is unavailable.
        }
      }
    }
  };

  const handleParse = () => {
    if (!file) {
      toast({
        title: t("poimport.noFileSelected"),
        description: t("poimport.pleaseSelectAnExcel"),
        variant: "destructive",
      });
      return;
    }
    if (!navigator.onLine) {
      toast({
        title: t("poimport.notAvailableOffline"),
        description: t("poimport.fileImportsRequireA"),
        variant: "destructive",
      });
      return;
    }
    const formData = new FormData();
    formData.append("file", file);
    parseMutation.mutate(formData);
  };

  const selectedContainer = preview?.preview?.find((c: POImportContainer) => c.containerNumber === containerNumber);
  const isNativeZmw = requiresImportCurrency
    ? importCurrency === "ZMW"
    : Boolean(selectedContainer?.items.some((item) => item.currency?.toUpperCase() === "ZMW"));
  const priceText = priceTextIn(isNativeZmw ? "ZMW" : "USD");
  const { data: approvedRate, isLoading: rateLoading } = useQuery<{ rate: string } | null>({
    queryKey: ["/api/exchange-rates/latest", selectedCompany?.id, "USD", "ZMW", importDate],
    enabled: isNativeZmw && Boolean(selectedCompany?.id) && Boolean(importDate),
    queryFn: async () => {
      const response = await fetch(`/api/exchange-rates/latest?fromCurrency=USD&toCurrency=ZMW&asOf=${importDate}`, {
        credentials: "include",
      });
      if (!response.ok) throw new Error(poimportText("poimport.unableToLoadThe"));
      return response.json();
    },
  });
  useEffect(() => setValidationResult(null), [approvedRate?.rate, isNativeZmw, setValidationResult]);
  const lockedRate = isNativeZmw ? (approvedRate?.rate ?? "") : undefined;
  const hasValidationErrors = Boolean(validationResult?.errors?.length);
  const isValidated = validationResult !== null;

  const buildPayload = useCallback(() => {
    const parsed = defined(preview, "parsed import preview");
    return {
      fileHash: parsed.fileHash,
      fileName: parsed.fileName,
      containerNumber,
      supplierId: Number.parseInt(selectedSupplier, 10),
      importDate,
      exchangeRate: lockedRate,
      currency: requiresImportCurrency ? importCurrency || undefined : undefined,
      preview: parsed.preview,
      freightPaidBy,
      freightParentAccountId: freightParentAccountId ? Number.parseInt(freightParentAccountId, 10) : null,
    };
  }, [
    preview,
    containerNumber,
    selectedSupplier,
    importDate,
    lockedRate,
    requiresImportCurrency,
    importCurrency,
    freightPaidBy,
    freightParentAccountId,
  ]);

  const refreshStockItemsMutate = refreshStockItemsMutation.mutate;
  return {
    handleFileChange,
    handleParse,
    selectedContainer,
    isNativeZmw,
    priceText,
    rateLoading,
    lockedRate,
    hasValidationErrors,
    isValidated,
    buildPayload,
    refreshStockItemsMutate,
  };
}
