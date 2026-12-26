// Extracted from ./useCreateProformaV5Model.ts: draft, customer and catalogue state for the V5 proforma drawer.
import { useCallback, useEffect } from "react";
import { useMutation } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import type { BaleProduct, Draft, Props } from "./types";
import { clearDraft, saveDraft } from "./utils";
import { useCreateProformaV5FormState } from "./useCreateProformaV5FormState";
import { normalizeFactoryPriceCode } from "@shared/factoryPriceFallback";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";
import { saveErrorToast } from "@/lib/saveErrorToast";

export function useCreateProformaV5DataModel({
  open,
  onClose,
  articleRows,
  onSuccess,
}: {
  open: Props["open"];
  onClose: Props["onClose"];
  articleRows: Props["articleRows"];
  onSuccess: Props["onSuccess"];
}) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const createProformaV5FormState = useCreateProformaV5FormState(articleRows, open);
  const {
    toast,
    qc,
    customerId,
    setCustomerId,
    proformaName,
    setProformaName,
    destination,
    setDestination,
    isActive,
    setIsActive,
    quantities,
    setQuantities,
    sellingPrices,
    setSellingPrices,
    sendToLoading,
    setSendToLoading,
    containerCount,
    setContainerCount,
    containerNames,
    setContainerNames,
    pricingModes,
    setPricingModes,
    kgPrices,
    setKgPrices,
    draftStatus,
    setDraftStatus,
    appliedPrice,
    setAppliedPrice,
    errors,
    setErrors,
    hideNonPositive,
    setHideNonPositive,
    showZeroItems,
    setShowZeroItems,
    showNegativeOnly,
    setShowNegativeOnly,
    showGarbageWipers,
    setShowGarbageWipers,
    articleSearch,
    setArticleSearch,
    catalogFilter,
    setCatalogFilter,
    catalogCategories,
    draftTimer,
    draftStatusTimer,
    qtyRefs,
    customersQuery,
    productsQuery,
    customerPriceListQuery,
  } = createProformaV5FormState;

  const productMap = useCallback((): Map<string, BaleProduct> => {
    const m = new Map<string, BaleProduct>();
    for (const p of productsQuery.data || []) {
      m.set(p.code, p);
      m.set(normalizeFactoryPriceCode(p.code), p);
      if (p.articleCode) m.set(p.articleCode, p);
      if (p.articleCode) m.set(normalizeFactoryPriceCode(p.articleCode), p);
    }
    for (const row of articleRows) {
      const product = m.get(normalizeFactoryPriceCode(row.articleCode));
      if (product) m.set(row.articleCode, product);
    }
    return m;
  }, [productsQuery.data, articleRows]);

  function resetForm() {
    setCustomerId("");
    setProformaName("");
    setIsActive(true);
    setQuantities({});
    setSellingPrices({});
    setSendToLoading(false);
    setContainerCount("1");
    setContainerNames(["Container 1"]);
    setAppliedPrice(null);
    setErrors({});
    setHideNonPositive(false);
    setShowZeroItems(false);
    setShowNegativeOnly(false);
    setShowGarbageWipers(false);
  }

  const createMutation = useMutation({
    mutationFn: async (payload: object) => apiRequest("POST", "/api/factory/v5/proforma-with-loading", payload),
    onSuccess: () => {
      // Creating a proforma never rewrites saved agreed-price lists.
      clearDraft();
      resetForm();
      void qc.invalidateQueries({ queryKey: ["/api/factory/v5/stock-allocation"], refetchType: "active" });
      toast({
        title: t("factory-sales.proformaCreated"),
        description: sendToLoading
          ? t("factory-sales.proformaLoadingContainerS", { count: String(containerNames.length) })
          : t("factory-sales.stockAllocationHasBeen"),
      });
      onClose();
      onSuccess();
    },
    onError: saveErrorToast(toast, { title: t("factory-sales.failedToCreateProforma") }),
  });

  const triggerAutosave = useCallback(
    (data: Draft) => {
      if (draftTimer.current) clearTimeout(draftTimer.current);
      draftTimer.current = setTimeout(() => {
        saveDraft(data);
        setDraftStatus("saved");
        if (draftStatusTimer.current) clearTimeout(draftStatusTimer.current);
        draftStatusTimer.current = setTimeout(() => setDraftStatus("idle"), 2000);
      }, 800);
    },
    [setDraftStatus, draftTimer, draftStatusTimer]
  );

  useClearTimersOnUnmount(draftTimer, draftStatusTimer);

  return {
    toast,
    customerId,
    setCustomerId,
    proformaName,
    setProformaName,
    destination,
    setDestination,
    isActive,
    setIsActive,
    quantities,
    setQuantities,
    sellingPrices,
    setSellingPrices,
    sendToLoading,
    setSendToLoading,
    containerCount,
    setContainerCount,
    containerNames,
    setContainerNames,
    pricingModes,
    setPricingModes,
    kgPrices,
    setKgPrices,
    draftStatus,
    appliedPrice,
    setAppliedPrice,
    errors,
    setErrors,
    hideNonPositive,
    setHideNonPositive,
    showZeroItems,
    setShowZeroItems,
    showNegativeOnly,
    setShowNegativeOnly,
    showGarbageWipers,
    setShowGarbageWipers,
    articleSearch,
    setArticleSearch,
    catalogFilter,
    setCatalogFilter,
    catalogCategories,
    qtyRefs,
    customersQuery,
    productsQuery,
    customerPriceListQuery,
    productMap,
    createMutation,
    triggerAutosave,
  };
}

type TimerRef = ReturnType<typeof useCreateProformaV5FormState>["draftTimer"];

/** Pending autosave timers must not fire after the drawer unmounts. */
function useClearTimersOnUnmount(draftTimer: TimerRef, draftStatusTimer: TimerRef) {
  useEffect(
    () => () => {
      if (draftTimer.current) clearTimeout(draftTimer.current);
      if (draftStatusTimer.current) clearTimeout(draftStatusTimer.current);
    },
    [draftTimer, draftStatusTimer]
  );
}
