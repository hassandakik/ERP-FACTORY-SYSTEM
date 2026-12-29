import { fetchParentFreightAccounts } from "@/lib/api/parentFreightAccounts";
import { parsePurchaseOrderUpload } from "@/lib/api/parsePurchaseOrderUpload";
// Extracted from ./POImport.tsx to keep that module under the source-size cap.
import { useMutation, useQuery } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { useCompany } from "@/contexts/CompanyContext";
import { type PurchaseImportCurrency } from "@shared/poImportCurrency";
import type { Supplier } from "@shared/schema";
import {
  type POImportContainer,
  type POImportDraft,
  type POImportPayload,
  type POImportPreview,
  type POValidationResult,
  withResolvedStockItems,
} from "./poImportShared";

import { API } from "@/lib/api/endpoints";
import { OFFLINE_MODE_ENABLED } from "@/lib/featureFlags";
import { captureCompanyReadSnapshot, assertCompanyReadSnapshot } from "@/lib/companyCacheScope";
import { useOfflineReviewDraft } from "@/components/useOfflineReviewDraft";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { poimportCatalog, poimportText } from "@/i18n/catalog/poimport";
import { saveErrorToast } from "@/lib/saveErrorToast";
import { useSaveAction } from "@/hooks/use-save-action";

/** Revalidate the exact current payload online before importing; saved validation is never authoritative. */
export async function revalidateImportPayload(
  data: POImportPayload,
  selectedCompanyId: number | undefined,
  previewCompanyId: number | null
) {
  const scope = captureCompanyReadSnapshot();
  if (!scope.companyId || scope.companyId !== selectedCompanyId || previewCompanyId !== scope.companyId)
    throw new Error(poimportText("poimport.poPreviewCompanyChanged"));
  assertCompanyReadSnapshot(scope);
  const validation = await apiRequest("POST", API.poImport.validate.path, data);
  if (!validation.ok || validation.headers.has("X-ERP-Offline-Snapshot"))
    throw new Error(poimportText("poimport.livePoValidationRequired"));
  const result: POValidationResult = await validation.json();
  assertCompanyReadSnapshot(scope);
  if (!Array.isArray(result.errors) || result.errors.length > 0)
    throw new Error(poimportText("poimport.poValidationChangedReview"));
}

function validationToast(errorCount: number) {
  return {
    title: errorCount === 0 ? poimportText("poimport.validationPassed2") : poimportText("poimport.validationFailed"),
    description:
      errorCount === 0
        ? poimportText("poimport.allItemsValidatedSuccessfully2")
        : poimportText("poimport.foundErrorSPlease", { errorCount: String(errorCount) }),
    variant: errorCount === 0 ? ("default" as const) : ("destructive" as const),
  };
}

type ImportResult = {
  containerNumber?: string;
  itemsCount?: number;
  factoryDispatchReceipt?: { origin: { factoryDispatchId: number | string } } | null;
};

export function importSuccessToast(data: ImportResult) {
  return {
    title: data.factoryDispatchReceipt
      ? poimportText("poimport.factoryTruckPoImported")
      : poimportText("poimport.importSuccessful"),
    description: data.factoryDispatchReceipt
      ? poimportText("poimport.factoryDispatchLinkedTo", {
          factoryDispatchId: String(data.factoryDispatchReceipt.origin.factoryDispatchId),
          containerNumber: String(data.containerNumber),
        })
      : poimportText("poimport.containerImportedWithItems", {
          containerNumber: String(data.containerNumber),
          itemsCount: String(data.itemsCount),
        }),
  };
}

export function usePOImportReferenceData(companyId: number | undefined) {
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
    queryFn: fetchParentFreightAccounts,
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

export function usePOParseValidation({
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
  const { t } = useModuleTranslation(poimportCatalog);
  const parseMutation = useSaveAction({
    mutationFn: async (formData: FormData) => {
      requireLive();
      return parsePurchaseOrderUpload(formData);
    },
    networkMode: OFFLINE_MODE_ENABLED ? "always" : "online",
    success: (data) => ({
      title: t("poimport.fileParsedSuccessfully"),
      description: t("poimport.fileFound", {
        containers: data.preview.length,
        items: data.preview.reduce((sum: number, p: POImportContainer) => sum + p.itemsCount, 0),
      }),
    }),
    onSaved: (data) => {
      reviewDraft.forgetCurrentDraft();
      setPreview(data);
      setImportCurrency("");
      setPreviewCompanyId(selectedCompany?.id ?? null);
      setValidationResult(null);
      if (data.preview.length > 0) setContainerNumber(data.preview[0].containerNumber || "");
    },
    errorTitle: t("poimport.parseError"),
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
    onError: saveErrorToast(toast, { title: t("poimport.validationError") }),
  });

  return { parseMutation, validateMutation };
}
