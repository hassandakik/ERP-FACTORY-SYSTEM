// Extracted from ./useFactoryMonthlyProductionMatrixState.tsx
import { useMemo } from "react";
import type { useFactoryMonthlyProductionMatrixData } from "./useFactoryMonthlyProductionMatrixData";

export function useFactoryMonthlyProductionMatrixCategories({
  data,
  setSelectedCategories,
  orderedIds,
}: Pick<ReturnType<typeof useFactoryMonthlyProductionMatrixData>, "data" | "setSelectedCategories" | "orderedIds">) {
  const counts = useMemo(() => {
    const map = new Map<number, Map<string, number>>();
    for (const record of data?.monthly ?? []) {
      let byMonth = map.get(record.productId);
      if (!byMonth) {
        byMonth = new Map();
        map.set(record.productId, byMonth);
      }
      byMonth.set(record.month, record.quantity);
    }
    return map;
  }, [data?.monthly]);
  const categories = useMemo(
    () => [...new Set((data?.products ?? []).map((p) => p.categoryName))].sort(),
    [data?.products]
  );
  const toggleCategory = (value: string) => {
    setSelectedCategories((previous) =>
      previous.includes(value) ? previous.filter((item) => item !== value) : [...previous, value]
    );
  };
  const orderedProducts = useMemo(() => {
    const positions = new Map(orderedIds.map((id, i) => [id, i]));
    return [...(data?.products ?? [])].sort((a, b) => {
      const ap = positions.get(a.id),
        bp = positions.get(b.id);
      if (ap != null && bp != null) return ap - bp;
      if (ap != null) return -1;
      if (bp != null) return 1;
      return a.name.localeCompare(b.name) || a.id - b.id;
    });
  }, [data?.products, orderedIds]);
  return { counts, categories, toggleCategory, orderedProducts };
}
