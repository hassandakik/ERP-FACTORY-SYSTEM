import { useMemo } from "react";
import {
  doubleStickerSelection,
  stickerCopiesForProduct,
  type DoubleStickerColor,
} from "@shared/doubleStickerSelection";
import type { SelectionProduct } from "./NonBaleSelectionParts";

type SelectionFilters = {
  excluded: number[];
  selected: number[];
  selectedColors: DoubleStickerColor[];
  search: string;
  minKg: string;
  maxKg: string;
};

/** What the item picker shows for the current choices and filters. */
export function useSelectionView(
  data: { products: SelectionProduct[] } | undefined,
  { selected, excluded, selectedColors, search, minKg, maxKg }: SelectionFilters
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
  const rules = useMemo(
    () => doubleStickerSelection(selected, selectedColors, excluded),
    [selected, selectedColors, excluded]
  );
  const checked = useMemo(
    () => products.filter((item) => stickerCopiesForProduct(rules, item) === 2).map((item) => item.id),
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
  return { products, colorCounts, rules, checked: selectedColors.length ? checked : selected, filtered };
}

/** Keep color rules dynamic instead of copying all matches into manual selections. */
export function updateItemSelection(
  products: SelectionProduct[],
  rules: ReturnType<typeof doubleStickerSelection>,
  checkedIds: number[]
) {
  const checked = new Set(checkedIds);
  if (!rules.colorSlugs.size && !rules.excludedIds.size) return { selected: [...checked], excluded: [] };
  const selected: number[] = [];
  const excluded = new Set(rules.excludedIds);
  for (const item of products) {
    const matches = rules.colorSlugs.has(item.labelDesignColor || null);
    if (checked.has(item.id)) {
      excluded.delete(item.id);
      if (!matches || rules.productIds.has(item.id)) selected.push(item.id);
    } else if (matches) {
      excluded.add(item.id);
    }
  }
  return { selected, excluded: [...excluded] };
}
