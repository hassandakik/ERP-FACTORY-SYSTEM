// Extracted from ./MergeBaleProducts.tsx
import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSaveAction } from "@/hooks/use-save-action";
import { factoryApiRequest } from "@/lib/factoryApi";
import { useLocation } from "wouter";
import { productMatchesSearch } from "@shared/factoryProductSearch";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog, factoryStockText } from "@/i18n/catalog/factory-stock";

interface BaleProduct {
  id: number;
  code: string;
  articleCode: string | null;
  name: string;
  nameAr: string | null;
  active: boolean;
  totalBales: string;
  inStockBales: string;
}

type Step = "select" | "confirm" | "done";

export function useMergeBaleProductsState() {
  const { t } = useModuleTranslation(factoryStockCatalog);
  const [, navigate] = useLocation();

  const [step, setStep] = useState<Step>("select");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [targetId, setTargetId] = useState<number | null>(null);
  const [result, setResult] = useState<{ movedBales: number; mergedProducts: number; targetName: string } | null>(null);

  const {
    data: products = [],
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery<BaleProduct[]>({
    queryKey: ["/api/factory/bale-products/merge-stats"],
    queryFn: createQueryFn({ t }),
    retry: 1,
  });

  const mergeMutation = useSaveAction({
    mutationFn: async ({ targetId, sourceIds }: { targetId: number; sourceIds: number[] }) => {
      const res = await factoryApiRequest("POST", "/api/factory/bale-products/merge", { targetId, sourceIds });
      return res.json();
    },
    invalidate: [[API.factory.baleProducts.path], ["/api/factory/bale-products/merge-stats"]],
    onSaved: (data) => {
      setResult(data);
      setStep("done");
    },
    errorTitle: t("factory-stock.mergeFailed"),
  });

  const reset = () => {
    setStep("select");
    setSearch("");
    setSelected(new Set());
    setTargetId(null);
    setResult(null);
  };

  const { filteredProducts, selectedProducts } = useMemo(() => {
    const filteredProducts = search.trim() ? products.filter((p) => productMatchesSearch(p, search)) : products;
    const selectedProducts = products.filter((p) => selected.has(p.id));
    return { filteredProducts, selectedProducts };
  }, [products, search, selected]);

  const canProceed = selected.size >= 2 && targetId !== null;
  const target = products.find((p) => p.id === targetId);
  const sources = products.filter((p) => selected.has(p.id) && p.id !== targetId);
  return {
    navigate,
    step,
    setStep,
    search,
    setSearch,
    selected,
    setSelected,
    targetId,
    setTargetId,
    result,
    isLoading,
    isError,
    error,
    refetch,
    mergeMutation,
    reset,
    filteredProducts,
    selectedProducts,
    canProceed,
    target,
    sources,
  };
}

function createQueryFn({ t }: { t: typeof factoryStockText }) {
  return async () => {
    const res = await fetch("/api/factory/bale-products/merge-stats", { credentials: "include" });
    if (!res.ok) {
      const e = await res.json();
      throw new Error(e.message || t("factory-stock.failedToLoadProducts"));
    }
    return res.json();
  };
}
