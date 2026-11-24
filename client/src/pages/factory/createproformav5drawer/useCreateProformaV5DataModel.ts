// Extracted from ./useCreateProformaV5Model.ts: draft, customer and catalogue state for the V5 proforma drawer.
import type { ClientErrorLike } from "@/lib/clientError";
import { useCallback, useEffect } from "react";
import { useMutation } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import type { BaleProduct, Draft, Props } from "./types";
import { clearDraft, saveDraft } from "./utils";
import { useCreateProformaV5FormState } from "./useCreateProformaV5FormState";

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
    showZeroItems,
    setShowZeroItems,
    hideNonPositive,
    setHideNonPositive,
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
      if (p.articleCode) m.set(p.articleCode, p);
    }
    return m;
  }, [productsQuery.data]);

  useEffect(() => {
    if (!productsQuery.data) return;
    const map = productMap();
    setSellingPrices((prev) => {
      const next = { ...prev };
      for (const row of articleRows) {
        if (!next[row.articleCode]) {
          const p = map.get(row.articleCode);
          if (p?.sellingPrice && parseFloat(p.sellingPrice) > 0) next[row.articleCode] = p.sellingPrice;
        }
      }
      return next;
    });
  }, [productsQuery.data, articleRows, productMap, setSellingPrices]);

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
    setShowZeroItems(true);
    setHideNonPositive(false);
    setShowNegativeOnly(false);
    setShowGarbageWipers(false);
  }

  const createMutation = useMutation({
    mutationFn: async (payload: object) => apiRequest("POST", "/api/factory/v5/proforma-with-loading", payload),
    onSuccess: () => {
      // Creating a proforma never rewrites saved agreed-price lists.
      clearDraft();
      resetForm();
      qc.invalidateQueries({ queryKey: ["/api/factory/v5/stock-allocation"], refetchType: "active" });
      toast({
        title: "Proforma created",
        description: sendToLoading
          ? `Proforma + ${containerNames.length} loading container(s) created.`
          : "Stock allocation has been refreshed.",
      });
      onClose();
      onSuccess();
    },
    onError: (e: ClientErrorLike) => {
      toast({ title: "Failed to create proforma", description: e.message, variant: "destructive" });
    },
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

  // Pending autosave timers must not fire after the drawer unmounts.
  useEffect(
    () => () => {
      if (draftTimer.current) clearTimeout(draftTimer.current);
      if (draftStatusTimer.current) clearTimeout(draftStatusTimer.current);
    },
    [draftTimer, draftStatusTimer]
  );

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
    showZeroItems,
    setShowZeroItems,
    hideNonPositive,
    setHideNonPositive,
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
