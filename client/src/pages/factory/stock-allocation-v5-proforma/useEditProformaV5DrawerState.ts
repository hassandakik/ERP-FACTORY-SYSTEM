// Extracted from ./EditProformaV5Drawer.tsx to keep that module under the source-size cap.
import type { ClientErrorLike } from "@/lib/clientError";
import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { normalizeFactoryPriceCode, applyFactoryPriceSuggestions } from "@shared/factoryPriceFallback";
import {
  buildLineOp,
  catalogPrices,
  computeSuggestedPrices,
  linesToEditorState,
  type LineOpContext,
} from "./editProformaV5LineOps";
import type {
  ExistingLine,
  ProformaData,
  AgreedPriceRow,
  BaleProduct,
  Props,
} from "./useEditProformaV5DrawerStateTypes";
import { API } from "@/lib/api/endpoints";
export type { ArticleRow, Props } from "./useEditProformaV5DrawerStateTypes";

export function useEditProformaV5DrawerState({ open, onClose, proformaId, articleRows, onSuccess }: Props) {
  const { toast } = useToast();
  const qc = useQueryClient();

  const [proformaName, setProformaName] = useState("");
  const [destination, setDestination] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [pricingModes, setPricingModes] = useState<Record<string, "per_bale" | "per_kg">>({});
  const [kgPrices, setKgPrices] = useState<Record<string, string>>({});
  const [showZeroItems, setShowZeroItems] = useState(true);
  const [hideNonPositive, setHideNonPositive] = useState(false);
  const [showGarbageWipers, setShowGarbageWipers] = useState(false);
  const [catalogFilter, setCatalogFilter] = useState("__all__");
  const [articleSearch, setArticleSearch] = useState("");
  const catalogCategories = Array.from(
    new Set(articleRows.map((r) => r.categoryName?.trim()).filter((v): v is string => Boolean(v)))
  ).sort((a, b) => a.localeCompare(b));
  const [appliedPrice, setAppliedPrice] = useState<"sell" | "prod" | "customer" | null>(null);
  const [initialized, setInitialized] = useState(false);
  const qtyRefs = useRef<(HTMLInputElement | null)[]>([]);
  const suggestedPricesRef = useRef<Record<string, string>>({});
  const priceScopeRef = useRef("");

  const proformaQuery = useQuery<ProformaData>({
    queryKey: ["/api/factory/customer-proformas", proformaId],
    queryFn: async () => {
      const res = await fetch(`/api/factory/customer-proformas/${proformaId}`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to load proforma");
      return res.json();
    },
    enabled: open && !!proformaId,
  });

  // Price lookup is always scoped to customer + chosen destination.
  // Linking an old proforma never automatically changes its existing line prices.
  const customerId = proformaQuery.data?.customerId;
  const customerPriceListQuery = useQuery<AgreedPriceRow[]>({
    queryKey: [
      "/api/factory/customer-price-lists",
      customerId,
      proformaQuery.data?.companyId,
      destination.trim().toUpperCase(),
    ],
    queryFn: async () => {
      const res = await fetch(
        `/api/factory/customer-price-lists/${customerId}?destination=${encodeURIComponent(destination.trim())}`,
        { credentials: "include" }
      );
      if (!res.ok) throw new Error("Failed to load destination agreed prices");
      return res.json();
    },
    enabled: open && !!customerId && !!proformaQuery.data?.companyId && !!destination.trim(),
  });

  const productsQuery = useQuery<BaleProduct[]>({
    queryKey: [API.factory.baleProducts.path],
    queryFn: async () => {
      const res = await fetch(API.factory.baleProducts.path, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to load products");
      return res.json();
    },
    enabled: open,
  });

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

  // Pre-fill from loaded proforma data
  useEffect(() => {
    if (!proformaQuery.data || initialized) return;
    const pf = proformaQuery.data;
    setProformaName(pf.name);
    setDestination(pf.destination ?? "");
    setIsActive(pf.isActive ?? true);
    const state = linesToEditorState(pf.lines);
    setQuantities(state.quantities);
    setPrices(state.prices);
    setPricingModes(state.modes);
    setKgPrices(state.kgs);
    setInitialized(true);
  }, [proformaQuery.data, initialized]);

  // Added articles inherit an agreed price, then selling price. Existing
  // document lines and prices the user has typed retain their own values.
  useEffect(() => {
    if (!open || !initialized) return;
    const scope = `${proformaId}:${customerId}:${destination.trim().toUpperCase()}`;
    if (priceScopeRef.current !== scope) {
      const previous = suggestedPricesRef.current;
      setPrices((prev) => applyFactoryPriceSuggestions(prev, previous, {}));
      suggestedPricesRef.current = {};
      priceScopeRef.current = scope;
    }
    if (!productsQuery.data || (customerId && destination.trim() && !customerPriceListQuery.isSuccess)) return;
    const { suggestions, previous } = computeSuggestedPrices({
      lines: proformaQuery.data?.lines ?? [],
      priceList: customerPriceListQuery.data ?? [],
      products: productMap(),
      articleRows,
      previousSuggestions: suggestedPricesRef.current,
    });
    setPrices((prev) => applyFactoryPriceSuggestions(prev, previous, suggestions));
    suggestedPricesRef.current = suggestions;
  }, [
    open,
    initialized,
    proformaId,
    customerId,
    destination,
    productsQuery.data,
    customerPriceListQuery.data,
    customerPriceListQuery.isSuccess,
    proformaQuery.data,
    productMap,
    articleRows,
  ]);

  // Reset when dialog closes/reopens
  useEffect(() => {
    if (!open) {
      setInitialized(false);
      setQuantities({});
      setPrices({});
      setPricingModes({});
      setKgPrices({});
      setProformaName("");
      setDestination("");
      setAppliedPrice(null);
      setShowZeroItems(true);
      setHideNonPositive(false);
      setShowGarbageWipers(false);
      setCatalogFilter("__all__");
      suggestedPricesRef.current = {};
      priceScopeRef.current = "";
    }
  }, [open]);

  // Ctrl+S to save
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "s") {
        e.preventDefault();
        if (!saveMutation.isPending && proformaName.trim()) saveMutation.mutate();
      }
    };
    if (open) window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      const pf = proformaQuery.data;
      if (!pf) throw new Error("The proforma is still loading. Try again in a moment.");
      if (!destination.trim()) throw new Error("Select a destination before saving this proforma");
      const lineMap = new Map<string, ExistingLine>();
      for (const l of pf.lines) lineMap.set(l.articleCode, l);

      // 1. Update proforma header
      await apiRequest("PUT", `/api/factory/customer-proformas/${proformaId}`, {
        name: proformaName.trim(),
        destination: destination.trim(),
        isActive,
      });

      // 2. Process each article row
      const ctx: LineOpContext = { proformaId, quantities, prices, pricingModes, kgPrices, lineMap };
      const ops: Promise<unknown>[] = [];
      for (const row of articleRows) {
        const op = buildLineOp(row, ctx);
        if (op) ops.push(op);
      }
      await Promise.all(ops);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["/api/factory/v5/stock-allocation"], refetchType: "active" });
      void qc.invalidateQueries({ queryKey: ["/api/factory/customer-proformas", proformaId] });
      void qc.invalidateQueries({
        predicate: (q) => {
          const k = q.queryKey[0];
          return typeof k === "string" && k.startsWith("/api/factory/customer-proformas");
        },
      });
      toast({ title: "Proforma updated", description: "All changes saved." });
      onSuccess();
    },
    onError: (e: ClientErrorLike) => {
      toast({ title: "Failed to save", description: e.message, variant: "destructive" });
    },
  });

  function applyCatalogSellingPrice() {
    const next = catalogPrices(productMap(), articleRows, "sellingPrice");
    setPrices((prev) => ({ ...prev, ...next }));
    setAppliedPrice("sell");
  }

  function applyCatalogProductionPrice() {
    const next = catalogPrices(productMap(), articleRows, "productionPrice");
    setPrices((prev) => ({ ...prev, ...next }));
    setAppliedPrice("prod");
  }
  return {
    appliedPrice,
    applyCatalogProductionPrice,
    applyCatalogSellingPrice,
    articleRows,
    articleSearch,
    catalogCategories,
    catalogFilter,
    customerPriceListQuery,
    destination,
    hideNonPositive,
    initialized,
    isActive,
    kgPrices,
    onClose,
    prices,
    pricingModes,
    productMap,
    productsQuery,
    proformaName,
    proformaQuery,
    qtyRefs,
    quantities,
    saveMutation,
    setAppliedPrice,
    setArticleSearch,
    setCatalogFilter,
    setDestination,
    setHideNonPositive,
    setIsActive,
    setKgPrices,
    setPrices,
    setPricingModes,
    setProformaName,
    setQuantities,
    setShowGarbageWipers,
    setShowZeroItems,
    showGarbageWipers,
    showZeroItems,
    toast,
  };
}
