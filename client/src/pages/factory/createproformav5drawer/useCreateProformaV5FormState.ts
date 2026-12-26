// Extracted from ./useCreateProformaV5DataModel.ts
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import type { BaleProduct, Props } from "./types";
import { clearDraft, loadDraft } from "./utils";
import {
  normalizeFactoryPriceCode,
  applyFactoryPriceSuggestions,
  resolveFactoryBalePrice,
} from "@shared/factoryPriceFallback";
import {
  proformaCustomersQuery,
  proformaProductsQuery,
} from "../stock-allocation-v5-proforma/proformaReferenceQueries";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog, factorySalesText } from "@/i18n/catalog/factory-sales";

export function useCreateProformaV5FormState(
  articleRows: {
    open: Props["open"];
    onClose: Props["onClose"];
    articleRows: Props["articleRows"];
    onSuccess: Props["onSuccess"];
  }["articleRows"],
  open: {
    open: Props["open"];
    onClose: Props["onClose"];
    articleRows: Props["articleRows"];
    onSuccess: Props["onSuccess"];
  }["open"]
) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const { toast } = useToast();
  const qc = useQueryClient();

  const draft = loadDraft();
  const [customerId, setCustomerId] = useState(draft?.customerId ?? "");
  const [proformaName, setProformaName] = useState(draft?.proformaName ?? "");
  const [destination, setDestination] = useState(draft?.destination ?? "");
  const [isActive, setIsActive] = useState(draft?.isActive ?? true);
  const [quantities, setQuantities] = useState<Record<string, string>>(draft?.quantities ?? {});
  const [sellingPrices, setSellingPrices] = useState<Record<string, string>>(draft?.sellingPrices ?? {});
  const [sendToLoading, setSendToLoading] = useState(draft?.sendToLoading ?? false);
  const [containerCount, setContainerCount] = useState(draft?.containerCount ?? "1");
  const [containerNames, setContainerNames] = useState<string[]>(draft?.containerNames ?? ["Container 1"]);
  const [pricingModes, setPricingModes] = useState<Record<string, "per_bale" | "per_kg">>({});
  const [kgPrices, setKgPrices] = useState<Record<string, string>>({});
  const [draftStatus, setDraftStatus] = useState<"idle" | "saved">("idle");
  const [appliedPrice, setAppliedPrice] = useState<"sell" | "prod" | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [hideNonPositive, setHideNonPositive] = useState(false);
  const [showZeroItems, setShowZeroItems] = useState(false);
  const [showNegativeOnly, setShowNegativeOnly] = useState(false);
  const [showGarbageWipers, setShowGarbageWipers] = useState(false);
  const [articleSearch, setArticleSearch] = useState("");
  const [catalogFilter, setCatalogFilter] = useState("__all__");
  const catalogCategories = Array.from(
    new Set(articleRows.map((r) => r.categoryName?.trim()).filter((v): v is string => Boolean(v)))
  ).sort((a, b) => a.localeCompare(b));
  const draftTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const draftStatusTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const qtyRefs = useRef<(HTMLInputElement | null)[]>([]);
  const lastPriceScopeRef = useRef<string | null>(null);
  const lastSuggestedPricesRef = useRef<Record<string, string>>({});

  // Reset to blank every time the dialog opens
  useEffect(() => {
    if (open) {
      clearDraft();
      setCustomerId("");
      setProformaName("");
      setDestination("");
      setIsActive(true);
      setQuantities({});
      setSellingPrices({});
      setPricingModes({});
      setKgPrices({});
      setSendToLoading(false);
      setContainerCount("1");
      setContainerNames(["Container 1"]);
      setAppliedPrice(null);
      setErrors({});
      setHideNonPositive(false);
      setShowZeroItems(false);
      setShowNegativeOnly(false);
      setShowGarbageWipers(false);
      setArticleSearch("");
      setCatalogFilter("__all__");
      lastPriceScopeRef.current = null;
      lastSuggestedPricesRef.current = {};
    }
  }, [open]);

  // When container count changes, regenerate default names (preserving user edits)
  useEffect(() => {
    const n = Math.max(1, Math.min(100, parseInt(containerCount) || 1));
    setContainerNames((prev) => {
      const next = [...prev];
      while (next.length < n) next.push(`Container ${next.length + 1}`);
      return next.slice(0, n);
    });
  }, [containerCount]);

  const customersQuery = useQuery({ ...proformaCustomersQuery(), enabled: open });

  const productsQuery = useQuery({ ...proformaProductsQuery(), enabled: open });

  // Price suggestions belong to the selected customer AND destination.
  // Never fall back to another destination's agreed price list.
  const customerPriceListQuery = useQuery<{ article_code: string; price_per_bale: string }[]>({
    queryKey: ["/api/factory/customer-price-lists", customerId, destination.trim().toUpperCase()],
    queryFn: createCustomerPriceListQueryQueryFn({ customerId, destination, t }),
    enabled: open && !!customerId && !!destination.trim(),
    staleTime: 30_000,
  });

  // Start a fresh price scope when the customer or destination changes.
  useEffect(() => {
    if (!open) return;
    const scope = `${customerId}:${destination.trim().toUpperCase()}`;
    if (lastPriceScopeRef.current === scope) return;
    lastPriceScopeRef.current = scope;
    lastSuggestedPricesRef.current = {};
    setSellingPrices({});
    setAppliedPrice(null);
  }, [open, customerId, destination]);

  useEffect(() => {
    if (!open || !productsQuery.data) return;
    // Wait for this destination's agreement before displaying a catalog fallback.
    // Submitting earlier remains safe because the server also resolves prices.
    if (customerId && destination.trim() && !customerPriceListQuery.isSuccess) return;
    const agreements = new Map(
      (customerPriceListQuery.data ?? []).map((r) => [normalizeFactoryPriceCode(r.article_code), r.price_per_bale])
    );
    const products = new Map<string, BaleProduct>();
    for (const product of productsQuery.data) {
      products.set(normalizeFactoryPriceCode(product.code), product);
      if (product.articleCode) products.set(normalizeFactoryPriceCode(product.articleCode), product);
    }
    const suggestions: Record<string, string> = {};
    for (const row of articleRows) {
      const key = normalizeFactoryPriceCode(row.articleCode);
      const product = products.get(key);
      const price = resolveFactoryBalePrice({
        agreedPrice:
          agreements.get(key) ??
          agreements.get(normalizeFactoryPriceCode(product?.articleCode)) ??
          agreements.get(normalizeFactoryPriceCode(product?.code)),
        sellingPrice: product?.sellingPrice,
      });
      if (price) suggestions[row.articleCode] = price;
    }
    const previousSuggestions = lastSuggestedPricesRef.current;
    setSellingPrices((prev) => applyFactoryPriceSuggestions(prev, previousSuggestions, suggestions));
    lastSuggestedPricesRef.current = suggestions;
  }, [
    open,
    productsQuery.data,
    customerPriceListQuery.data,
    customerPriceListQuery.isSuccess,
    articleRows,
    customerId,
    destination,
  ]);
  return {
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
  };
}

function createCustomerPriceListQueryQueryFn({
  customerId,
  destination,
  t,
}: {
  customerId: string;
  destination: string;
  t: typeof factorySalesText;
}) {
  return async () => {
    if (!customerId || !destination.trim()) return [];
    const res = await fetch(
      `/api/factory/customer-price-lists/${customerId}?destination=${encodeURIComponent(destination.trim())}`,
      { credentials: "include" }
    );
    if (!res.ok) throw new Error(t("factory-sales.failedToFetchDestination"));
    return res.json();
  };
}
