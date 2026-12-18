// Extracted from ./POImport.tsx to keep that module under the source-size cap.
import type { ClientErrorLike } from "@/lib/clientError";
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { useCompany } from "@/contexts/CompanyContext";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { getSheetImportCurrency, type PurchaseImportCurrency } from "@shared/poImportCurrency";
import type { Supplier } from "@shared/schema";
import {
  draftStorageKey,
  type POImportContainer,
  type POImportDraft,
  type POImportPayload,
  type POImportPreview,
  type POValidationResult,
  withResolvedStockItems,
} from "./poImportShared";

import { toIsoLocalDate } from "@/lib/format/dates";
import { API } from "@/lib/api/endpoints";
import { OFFLINE_MODE_ENABLED } from "@/lib/featureFlags";
import { isKnownOffline } from "@/lib/offline/connectivityState";
import { captureCompanyReadSnapshot, assertCompanyReadSnapshot } from "@/lib/companyCacheScope";
import { useOfflineReviewDraft } from "@/components/useOfflineReviewDraft";
import { parsePOReviewDraft } from "./poReviewDraftSchema";
/** Revalidate the exact current payload online before importing; saved validation is never authoritative. */
async function revalidateImportPayload(
  data: POImportPayload,
  selectedCompanyId: number | undefined,
  previewCompanyId: number | null
) {
  const scope = captureCompanyReadSnapshot();
  if (!scope.companyId || scope.companyId !== selectedCompanyId || previewCompanyId !== scope.companyId)
    throw new Error("PO preview company changed.");
  assertCompanyReadSnapshot(scope);
  const validation = await apiRequest("POST", API.poImport.validate.path, data);
  if (!validation.ok || validation.headers.has("X-ERP-Offline-Snapshot"))
    throw new Error("Live PO validation required.");
  const result: POValidationResult = await validation.json();
  assertCompanyReadSnapshot(scope);
  if (!Array.isArray(result.errors) || result.errors.length > 0)
    throw new Error("PO validation changed. Review the current stock and supplier mapping before importing.");
}

function validationToast(errorCount: number) {
  return {
    title: errorCount === 0 ? "Validation passed" : "Validation failed",
    description:
      errorCount === 0
        ? "All items validated successfully. You can now import the data."
        : `Found ${errorCount} error(s). Please fix them before importing.`,
    variant: errorCount === 0 ? ("default" as const) : ("destructive" as const),
  };
}

type ImportResult = {
  containerNumber?: string;
  itemsCount?: number;
  factoryDispatchReceipt?: { origin: { factoryDispatchId: number | string } } | null;
};

function importSuccessToast(data: ImportResult) {
  return {
    title: data.factoryDispatchReceipt ? "Factory truck PO imported" : "Import successful",
    description: data.factoryDispatchReceipt
      ? `Factory dispatch ${data.factoryDispatchReceipt.origin.factoryDispatchId} linked to ERP container ${data.containerNumber}. Supplier purchase recorded through the existing ERP workflow.`
      : `Container ${data.containerNumber} imported with ${data.itemsCount} items`,
  };
}

export function useErpPOImportData() {
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const { selectedCompany } = useCompany();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<POImportPreview | null>(null);
  const [previewCompanyId, setPreviewCompanyId] = useState<number | null>(null);
  const [validationResult, setValidationResult] = useState<POValidationResult | null>(null);
  const [selectedSupplier, setSelectedSupplier] = useState<string>("");
  const [containerNumber, setContainerNumber] = useState<string>("");
  const [importDate, setImportDate] = useState<string>(toIsoLocalDate(new Date()));
  const [freightPaidBy, setFreightPaidBy] = useState<"supplier" | "parent">("supplier");
  const [freightParentAccountId, setFreightParentAccountId] = useState<string>("");
  // The company assignment response does not include displayCurrency. Read
  // the authoritative company settings already used by the currency header.
  const { baseCurrency, displayCurrency } = useCurrencyContext();
  const requiresImportCurrency = baseCurrency === "USD" && displayCurrency === "ZMW";
  const [selectedImportCurrency, setImportCurrency] = useState<"" | PurchaseImportCurrency>("");
  const sheetItems = preview?.preview.find((container) => container.containerNumber === containerNumber)?.items;
  const importCurrency = selectedImportCurrency || getSheetImportCurrency(sheetItems ?? []);
  useEffect(() => {
    setImportCurrency("");
    setValidationResult(null);
  }, [selectedCompany?.id]);

  // Keep the parsed PO draft across navigation to Stock and back (and a tab
  // refresh). The uploaded Excel bytes are no longer needed after parsing.
  // Only restore a draft for the active company, never another company's data.
  useEffect(() => {
    const companyId = selectedCompany?.id;
    if (!companyId) return;
    setFile(null);
    setValidationResult(null);
    // Never restore old, unscoped plaintext previews when secure offline mode is on.
    if (!OFFLINE_MODE_ENABLED)
      try {
        const saved = window.sessionStorage.getItem(draftStorageKey(companyId));
        if (saved) {
          const draft = JSON.parse(saved) as POImportDraft;
          if (draft.preview && Array.isArray(draft.preview.preview)) {
            setPreview(draft.preview);
            setPreviewCompanyId(companyId);
            setSelectedSupplier(draft.selectedSupplier || "");
            setContainerNumber(draft.containerNumber || "");
            setImportDate(draft.importDate || toIsoLocalDate(new Date()));
            setFreightPaidBy(draft.freightPaidBy === "parent" ? "parent" : "supplier");
            setFreightParentAccountId(draft.freightParentAccountId || "");
            setImportCurrency(draft.importCurrency || "");
            return;
          }
        }
      } catch {
        // Storage can be unavailable (private browsing or quota); regular
        // in-memory imports still work.
      }
    setPreview(null);
    setPreviewCompanyId(companyId);
    setSelectedSupplier("");
    setContainerNumber("");
    setFreightParentAccountId("");
    setImportCurrency("");
  }, [selectedCompany?.id]);

  useEffect(() => {
    const companyId = selectedCompany?.id;
    if (OFFLINE_MODE_ENABLED || !companyId || previewCompanyId !== companyId || !preview) return;
    const draft: POImportDraft = {
      preview,
      selectedSupplier,
      containerNumber,
      importDate,
      freightPaidBy,
      freightParentAccountId,
      importCurrency: selectedImportCurrency,
    };
    try {
      window.sessionStorage.setItem(draftStorageKey(companyId), JSON.stringify(draft));
    } catch {
      // Browser storage is optional; the active preview remains intact.
    }
  }, [
    selectedCompany?.id,
    previewCompanyId,
    preview,
    selectedSupplier,
    containerNumber,
    importDate,
    freightPaidBy,
    freightParentAccountId,
    selectedImportCurrency,
  ]);

  const { supplierDirectory, parentFreightAccounts, stockItemsUpdatedAt } = usePOImportReferenceData(
    selectedCompany?.id
  );
  const [validatedAgainstStockItemsAt, setValidatedAgainstStockItemsAt] = useState(0);
  const refreshInFlight = useRef(false);
  const reviewDraft = useOfflineReviewDraft<POImportDraft>({
    kind: "po-import",
    target: "preview",
    enabled: selectedCompany?.companyType === "erp",
    canSave: Boolean(preview && previewCompanyId === selectedCompany?.id && selectedCompany?.id),
    snapshot: () => {
      if (!preview || !selectedCompany?.id || previewCompanyId !== selectedCompany.id)
        throw new Error("No preview for the active company.");
      return {
        preview,
        selectedSupplier,
        containerNumber,
        importDate,
        freightPaidBy,
        freightParentAccountId,
        importCurrency: selectedImportCurrency,
      };
    },
    parse: parsePOReviewDraft,
    restore: (draft) => {
      setFile(null);
      setPreview(draft.preview);
      setPreviewCompanyId(selectedCompany?.id ?? null);
      setSelectedSupplier(draft.selectedSupplier);
      setContainerNumber(draft.containerNumber);
      setImportDate(draft.importDate);
      setFreightPaidBy(draft.freightPaidBy);
      setFreightParentAccountId(draft.freightParentAccountId);
      setImportCurrency(draft.importCurrency);
      setValidationResult(null);
      setValidatedAgainstStockItemsAt(0);
    },
    toast,
  });
  const requireLive = () => {
    if (OFFLINE_MODE_ENABLED && isKnownOffline())
      throw new Error("Reconnect to parse, validate or import. You can save an existing preview as an offline draft.");
    if (OFFLINE_MODE_ENABLED && reviewDraft.busy) throw new Error("Wait for the draft operation to finish.");
  };

  const { parseMutation, validateMutation } = usePOParseValidation({
    requireLive,
    reviewDraft,
    setPreview,
    setImportCurrency,
    setPreviewCompanyId,
    selectedCompany,
    setValidationResult,
    setContainerNumber,
    toast,
  });

  // Silent refresh: the already-parsed spreadsheet stays in memory while newly
  // created stock items are resolved against current server data.
  const refreshStockItemsMutation = useMutation({
    networkMode: OFFLINE_MODE_ENABLED ? "always" : "online",
    mutationFn: async (payload: POImportPayload): Promise<POValidationResult> => {
      requireLive();
      const res = await apiRequest("POST", API.poImport.validate.path, payload);
      return await res.json();
    },
    onSuccess: (data, payload) => {
      setPreview((current) => withResolvedStockItems(current, payload, data));
      // Don't turn a background lookup into an explicit user validation.
      setValidationResult((previous) => (previous === null ? null : data));
    },
    onSettled: () => {
      refreshInFlight.current = false;
    },
  });

  const importMutation = useMutation({
    networkMode: OFFLINE_MODE_ENABLED ? "always" : "online",
    mutationFn: async (data: POImportPayload) => {
      requireLive();
      if (OFFLINE_MODE_ENABLED) {
        await revalidateImportPayload(data, selectedCompany?.id, previewCompanyId);
        requireLive();
      }
      const res = await apiRequest("POST", API.poImport.import.path, data);
      return await res.json();
    },
    onSuccess: (data) => {
      void reviewDraft.clearAfterPosting();
      if (!OFFLINE_MODE_ENABLED && selectedCompany?.id) {
        try {
          window.sessionStorage.removeItem(draftStorageKey(selectedCompany.id));
        } catch {
          // The successful server import is authoritative.
        }
      }
      toast(importSuccessToast(data));
      void queryClient.invalidateQueries({ queryKey: [API.containers.list.path] });
      navigate("/containers");
    },
    onError: (error: ClientErrorLike) => {
      if (error?._handledGlobally) return;
      toast({ title: "Import error", description: error.message, variant: "destructive" });
    },
  });
  return {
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
    supplierDirectory,
    toast,
    validateMutation,
    validatedAgainstStockItemsAt,
    validationResult,
  };
}

function usePOImportReferenceData(companyId: number | undefined) {
  const {
    data: suppliers = [],
    isLoading: suppliersLoading,
    isError: suppliersError,
  } = useQuery<Supplier[]>({
    queryKey: companyQueryKey(API.suppliers.withParentFallback.path, companyId),
    enabled: Boolean(companyId),
    // Parent-company assignment can change while this page's company-scoped
    // supplier cache is still inside the normal 30-minute reference-data
    // stale window. PO Import must always re-check the server relationship on
    // entry so a newly created/linked child immediately inherits its parent's
    // suppliers instead of reusing an old empty list.
    staleTime: 0,
    refetchOnMount: "always",
  });

  const { data: parentFreightAccounts = [] } = useQuery<{ id: number; name: string; code: string }[]>({
    queryKey: companyQueryKey(API.purchaseOrders.parentFreightAccounts.path, companyId),
    enabled: Boolean(companyId),
    retry: false,
  });

  // Keep the parsed preview usable while a stock item is created elsewhere in
  // the app. StockItemCreateDialog invalidates this shared query key, which
  // gives the import screen a signal to re-check missing item references.
  const { dataUpdatedAt: stockItemsUpdatedAt } = useQuery({
    queryKey: [API.stockItems.list.path],
    enabled: Boolean(companyId),
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
  return {
    supplierDirectory: { suppliers, suppliersLoading, suppliersError },
    parentFreightAccounts,
    stockItemsUpdatedAt,
  };
}

function usePOParseValidation({
  requireLive,
  reviewDraft,
  setPreview,
  setImportCurrency,
  setPreviewCompanyId,
  selectedCompany,
  setValidationResult,
  setContainerNumber,
  toast,
}: {
  requireLive: () => void;
  reviewDraft: ReturnType<typeof useOfflineReviewDraft<POImportDraft>>;
  setPreview: React.Dispatch<React.SetStateAction<POImportPreview | null>>;
  setImportCurrency: (value: "" | PurchaseImportCurrency) => void;
  setPreviewCompanyId: (value: number | null) => void;
  selectedCompany: ReturnType<typeof useCompany>["selectedCompany"];
  setValidationResult: (value: POValidationResult | null) => void;
  setContainerNumber: (value: string) => void;
  toast: ReturnType<typeof useToast>["toast"];
}) {
  const parseMutation = useMutation({
    networkMode: OFFLINE_MODE_ENABLED ? "always" : "online",
    mutationFn: async (formData: FormData) => {
      requireLive();
      const res = await fetch(API.poImport.parse.path, { method: "POST", body: formData });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.message || "Failed to parse file");
      }
      return await res.json();
    },
    onSuccess: (data) => {
      reviewDraft.forgetCurrentDraft();
      setPreview(data);
      setImportCurrency("");
      setPreviewCompanyId(selectedCompany?.id ?? null);
      setValidationResult(null);
      if (data.preview.length > 0) setContainerNumber(data.preview[0].containerNumber || "");
      toast({
        title: "File parsed successfully",
        description: `Found ${data.preview.length} container(s) with ${data.preview.reduce(
          (sum: number, p: POImportContainer) => sum + p.itemsCount,
          0
        )} items. Click Validate to check the data.`,
      });
    },
    onError: (error: ClientErrorLike) => {
      if (error?._handledGlobally) return;
      toast({ title: "Parse error", description: error.message, variant: "destructive" });
    },
  });

  const validateMutation = useMutation({
    networkMode: OFFLINE_MODE_ENABLED ? "always" : "online",
    mutationFn: async (data: POImportPayload) => {
      requireLive();
      const res = await apiRequest("POST", API.poImport.validate.path, data);
      return await res.json();
    },
    onSuccess: (data: POValidationResult, payload: POImportPayload) => {
      setPreview((current) => withResolvedStockItems(current, payload, data));
      setValidationResult(data);
      const errorCount = data.errors?.length || 0;
      toast(validationToast(errorCount));
    },
    onError: (error: ClientErrorLike) => {
      if (error?._handledGlobally) return;
      toast({ title: "Validation error", description: error.message, variant: "destructive" });
    },
  });

  return { parseMutation, validateMutation };
}
