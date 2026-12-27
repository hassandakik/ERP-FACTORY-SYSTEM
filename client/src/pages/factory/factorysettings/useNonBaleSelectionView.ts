import { useMemo } from "react";
import {
  doubleStickerSelection,
  stickerCopiesForProduct,
  type DoubleStickerColor,
} from "@shared/doubleStickerSelection";
import type { SelectionProduct } from "./NonBaleSelectionParts";

type SelectionFilters = {
  selected: number[];
  selectedColors: DoubleStickerColor[];
  search: string;
  minKg: string;
  maxKg: string;
};

/** What the item picker shows for the current choices and filters. */
export function useSelectionView(
  data: { products: SelectionProduct[] } | undefined,
  { selected, selectedColors, search, minKg, maxKg }: SelectionFilters
) {
  const products = useMemo(() => data?.products ?? [], [data]);
  const colorCounts = useMemo(() => {
    const counts = new Map<DoubleStickerColor, number>();
    for (const item of products) {
      const slug = item.labelDesignColor || null;
      counts.set(slug, (counts.get(slug) ?? 0) + 1);
    }
    return counts;
  }, [products]);
  const rules = useMemo(() => doubleStickerSelection(selected, selectedColors), [selected, selectedColors]);
  const qualifyingCount = useMemo(
    () => products.filter((item) => stickerCopiesForProduct(rules, item) === 2).length,
    [products, rules]
  );
  const filtered = useMemo(
    () =>
      products.filter((item) => {
        const q = search.trim().toLowerCase();
        const weight = Number(item.weightKg);
        return (
          (!q || [item.name, item.code, item.articleCode ?? ""].some((v) => v.toLowerCase().includes(q))) &&
          (!minKg || (item.weightKg !== null && weight >= Number(minKg))) &&
          (!maxKg || (item.weightKg !== null && weight <= Number(maxKg)))
        );
      }),
    [products, search, minKg, maxKg]
  );
  return { products, colorCounts, rules, qualifyingCount, filtered };
}
