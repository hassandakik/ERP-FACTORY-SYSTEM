// Extracted from ./useStockEntryTabCartActions.ts
import { useEffect, useMemo } from "react";
import { useFactoryOperationalLocations } from "@/hooks/useFactoryOperationalLocations";
import { useMutation } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import type { FactoryBaleProduct } from "@shared/schema";
import { stockEntryProductMatchesSearch } from "./stockEntryProductSearch";
import { MAX_ITEMS_PER_ENTRY, useStockEntryTabFormState } from "./useStockEntryTabFormState";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";
import { saveErrorToast } from "@/lib/saveErrorToast";

/** A fresh one-bale cart line for a product, at its configured default weight. */
function newCartLine(product: FactoryBaleProduct) {
  const defaultWeight = product.weightPerBaleKg ? parseFloat(product.weightPerBaleKg) : 25;
  return {
    productId: product.id,
    product,
    qty: 1,
    weightPerBaleKg: defaultWeight,
    finalizedBy: null,
    overrideLogoId: null,
  };
}

export function useStockEntryTabScanning({
  baleProducts,
  cart,
  locations,
  modeApiRequest,
  pendingAdminAuth,
  quickCreateCategoryId,
  quickCreateGrade,
  quickCreateName,
  quickCreateWeight,
  scanInput,
  scanRef,
  selectedLocationId,
  setCart,
  setPendingAdminAuth,
  setPendingCreateName,
  setQuickCreateCategoryId,
  setQuickCreateGrade,
  setQuickCreateName,
  setQuickCreateOpen,
  setQuickCreateWeight,
  setScanError,
  setScanInput,
  setSelectedLocationId,
  setShowDropdown,
  toast,
  tr,
}: Pick<
  Pick<
    Awaited<ReturnType<typeof useStockEntryTabFormState>>,
    | "baleProducts"
    | "cart"
    | "locations"
    | "modeApiRequest"
    | "pendingAdminAuth"
    | "productionPositions"
    | "quickCreateCategoryId"
    | "quickCreateGrade"
    | "quickCreateName"
    | "quickCreateWeight"
    | "scanInput"
    | "scanRef"
    | "selectedLocationId"
    | "setCart"
    | "setPendingAdminAuth"
    | "setPendingCreateName"
    | "setProductionPositionByProduct"
    | "setQuickCreateCategoryId"
    | "setQuickCreateGrade"
    | "setQuickCreateName"
    | "setQuickCreateOpen"
    | "setQuickCreateWeight"
    | "setScanError"
    | "setScanInput"
    | "setSelectedLocationId"
    | "setShowDropdown"
    | "toast"
    | "tr"
  >,
  | "baleProducts"
  | "cart"
  | "locations"
  | "modeApiRequest"
  | "pendingAdminAuth"
  | "quickCreateCategoryId"
  | "quickCreateGrade"
  | "quickCreateName"
  | "quickCreateWeight"
  | "scanInput"
  | "scanRef"
  | "selectedLocationId"
  | "setCart"
  | "setPendingAdminAuth"
  | "setPendingCreateName"
  | "setQuickCreateCategoryId"
  | "setQuickCreateGrade"
  | "setQuickCreateName"
  | "setQuickCreateOpen"
  | "setQuickCreateWeight"
  | "setScanError"
  | "setScanInput"
  | "setSelectedLocationId"
  | "setShowDropdown"
  | "toast"
  | "tr"
>) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const quickCreateMutation = useMutation({
    mutationFn: async () => {
      const body: {
        name: string;
        categoryId?: number;
        weightPerBaleKg?: string;
        grade?: string;
        adminAuth?: { username: string; password: string };
      } = {
        name: quickCreateName,
      };
      if (quickCreateCategoryId) body.categoryId = parseInt(quickCreateCategoryId);
      if (quickCreateWeight) body.weightPerBaleKg = quickCreateWeight;
      if (quickCreateGrade) body.grade = quickCreateGrade;
      if (pendingAdminAuth) body.adminAuth = pendingAdminAuth;
      const response = await modeApiRequest("POST", API.factory.baleProducts.path, body);
      return await response.json();
    },
    onSuccess: (newProduct: FactoryBaleProduct) => {
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/bale-products?profile=picker"] });
      toast({
        title: t("factory-production.productCreated"),
        description: t("factory-production.createdWithArticleCode", {
          name: String(newProduct.name),
          articleCode: String(newProduct.articleCode),
        }),
      });
      setQuickCreateOpen(false);
      setQuickCreateName("");
      setQuickCreateCategoryId("");
      setQuickCreateWeight("");
      setQuickCreateGrade("");
      setPendingAdminAuth(null);
      setPendingCreateName("");
      setScanInput("");
      setShowDropdown(false);
      if (cart.length >= MAX_ITEMS_PER_ENTRY) {
        toast({
          title: tr("factory.stockEntry.baleLimitReached"),
          description: tr("factory.stockEntry.finishBeforeAdding"),
          variant: "destructive",
        });
        return;
      }
      setCart((prev) => {
        if (prev.length >= MAX_ITEMS_PER_ENTRY) return prev;
        return [...prev, newCartLine(newProduct)];
      });
    },
    onError: saveErrorToast(toast, { title: t("factory-production.saveFailed") }),
  });

  const activeProducts = useMemo(() => (baleProducts || []).filter((p) => p.active), [baleProducts]);
  const { options: activeLocations } = useFactoryOperationalLocations(
    locations,
    selectedLocationId,
    setSelectedLocationId
  );

  useEffect(() => {
    const active = document.activeElement;
    const isOtherInputFocused =
      active &&
      active !== scanRef.current &&
      (active.tagName === "INPUT" || active.tagName === "TEXTAREA" || active.tagName === "SELECT");
    if (scanRef.current && !isOtherInputFocused) scanRef.current.focus();
  }, [cart, scanRef]);

  const handleScan = (value: string) => {
    if (!value.trim()) return;
    setScanError("");

    const trimmed = value.trim().toLowerCase();
    const product = activeProducts?.find(
      (p) => p.articleCode?.toLowerCase() === trimmed || p.code.toLowerCase() === trimmed
    );

    if (!product) {
      setScanError(t("factory-production.unknownProduct", { value: String(value) }));
      setScanInput("");
      return;
    }

    const existingInCart = cart.some((item) => item.productId === product.id);
    if (!existingInCart && cart.length >= MAX_ITEMS_PER_ENTRY) {
      toast({
        title: tr("factory.stockEntry.baleLimitReached"),
        description: tr("factory.stockEntry.baleLimitConfirmFirst"),
        variant: "destructive",
      });
      setScanInput("");
      return;
    }

    setCart((prev) => {
      const existing = prev.find((item) => item.productId === product.id);
      if (existing) {
        return prev.map((item) => (item.productId === product.id ? { ...item, qty: item.qty + 1 } : item));
      }
      if (prev.length >= MAX_ITEMS_PER_ENTRY) return prev;
      return [...prev, newCartLine(product)];
    });

    setScanInput("");
  };

  const handleScanKeyDown = createHandleScanKeyDown({ handleScan, scanInput });

  const filteredProducts = useMemo(
    () => (scanInput.trim() ? activeProducts.filter((p) => stockEntryProductMatchesSearch(p, scanInput)) : []),
    [activeProducts, scanInput]
  );
  return { quickCreateMutation, activeLocations, handleScan, handleScanKeyDown, filteredProducts };
}

function createHandleScanKeyDown({
  handleScan,
  scanInput,
}: {
  handleScan: (value: string) => void;
  scanInput: string;
}) {
  return (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleScan(scanInput);
    }
  };
}
