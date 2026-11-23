// Extracted from ./useFactoryMonthlyProductionMatrixState.tsx
import { type MatrixResponse } from "./FactoryMonthlyProductionMatrixCurrentMonth";
import type { useFactoryMonthlyProductionMatrixStatePart1 } from "./useFactoryMonthlyProductionMatrixStatePart1";
import type { useFactoryMonthlyProductionMatrixStatePart2 } from "./useFactoryMonthlyProductionMatrixStatePart2";

export function useFactoryMonthlyProductionMatrixStatePart3({
  mhd,
  search,
  selectedCategories,
  recordChanges,
  saving,
  navigate,
  months,
  data,
  orderedIds,
  setOrderedIds,
  setSaving,
  t,
  queryClient,
  queryKey,
  toast,
  orderedProducts,
  counts,
}: Pick<
  ReturnType<typeof useFactoryMonthlyProductionMatrixStatePart1>,
  | "mhd"
  | "search"
  | "selectedCategories"
  | "recordChanges"
  | "saving"
  | "navigate"
  | "months"
  | "data"
  | "orderedIds"
  | "setOrderedIds"
  | "setSaving"
  | "t"
  | "queryClient"
  | "queryKey"
  | "toast"
> &
  Pick<ReturnType<typeof useFactoryMonthlyProductionMatrixStatePart2>, "orderedProducts" | "counts">) {
  const mhdOrderedProducts = mhd.sortRows(orderedProducts, (product) => product.articleCode);
  const rowPositionById = new Map(mhdOrderedProducts.map((product, index) => [product.id, index + 1]));
  const visibleProducts = mhdOrderedProducts.filter((product) => {
    const q = search.trim().toLowerCase();
    return (
      (selectedCategories.length === 0 || selectedCategories.includes(product.categoryName)) &&
      (!q ||
        [mhd.nameFor(product.articleCode, product.name), product.articleCode, product.categoryName].some((v) =>
          v.toLowerCase().includes(q)
        ))
    );
  });
  const canReorder =
    recordChanges.allowed && mhd.mode === "standard" && !search.trim() && selectedCategories.length === 0 && !saving;
  const byId = (productId: number, month: string) => counts.get(productId)?.get(month) ?? 0;
  const openWorkerBreakdown = (productId: number, selectedMonths: string[]) => {
    if (selectedMonths.length === 0) return;
    const params = new URLSearchParams({ months: selectedMonths.join(",") });
    navigate("/factory/monthly-production-matrix/" + productId + "/workers?" + params.toString());
  };
  const rowTotal = (id: number) => months.reduce((sum, month) => sum + byId(id, month), 0);
  const persistOrder = async (next: number[]): Promise<boolean> => {
    if (!data || saving || !recordChanges.allowed) return false;
    const current = orderedProducts.map((product) => product.id);
    if (next.every((id, index) => id === current[index])) return true;
    const before = orderedIds;
    setOrderedIds(next);
    setSaving(true);
    try {
      const response = await fetch("/api/factory/monthly-production-matrix/order", {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productIds: next }),
      });
      if (!response.ok) throw new Error(t("monthlyProduction.orderError"));
      queryClient.setQueryData<MatrixResponse>(queryKey, { ...data, rowOrder: next });
      toast({ title: t("monthlyProduction.orderSaved"), description: t("monthlyProduction.sharedSaved") });
      return true;
    } catch {
      setOrderedIds(before);
      toast({
        title: t("monthlyProduction.orderError"),
        description: t("monthlyProduction.restored"),
        variant: "destructive",
      });
      return false;
    } finally {
      setSaving(false);
    }
  };
  return { rowPositionById, visibleProducts, canReorder, byId, openWorkerBreakdown, rowTotal, persistOrder };
}
