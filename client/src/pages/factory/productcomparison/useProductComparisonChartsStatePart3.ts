// Extracted from ./useProductComparisonChartsState.tsx
import { useMemo } from "react";
import { deriveGrade } from "@/pages/factory/productioncomparison/utils";
import {
  localizedCategoryName,
  localizedProductName,
  productKey,
  type BaleProductCatalogRow,
} from "./ProductComparisonChartsStat";
import type { useProductComparisonChartsStatePart1 } from "./useProductComparisonChartsStatePart1";

export function useProductComparisonChartsStatePart3({
  activeCatalog,
  categories,
  language,
  locale,
  selectedProducts,
  selectedCategories,
  selectedGrades,
}: Pick<
  ReturnType<typeof useProductComparisonChartsStatePart1>,
  "activeCatalog" | "categories" | "language" | "locale" | "selectedProducts" | "selectedCategories" | "selectedGrades"
>) {
  const gradeOptions = useMemo(() => {
    const grades = new Set<string>();
    for (const product of activeCatalog) {
      const grade = deriveGrade(product.articleCode || product.code || "");
      if (grade !== "—") grades.add(grade);
    }
    return [...grades].sort();
  }, [activeCatalog]);

  const categoryOptions = useMemo(
    () =>
      categories
        .slice()
        .sort((a, b) => localizedCategoryName(a, language).localeCompare(localizedCategoryName(b, language), locale))
        .map((category) => ({ value: String(category.id), label: localizedCategoryName(category, language) })),
    [categories, language, locale]
  );

  const catalogByKey = useMemo(() => {
    const map = new Map<string, BaleProductCatalogRow>();
    for (const product of activeCatalog) {
      const key = productKey(product);
      if (key) map.set(key, product);
    }
    return map;
  }, [activeCatalog]);

  const productOptions = useMemo(() => {
    return activeCatalog
      .filter((product) => {
        const key = productKey(product);
        if (!key) return false;
        if (selectedProducts.includes(key)) return true;
        if (selectedCategories.length > 0 && !selectedCategories.includes(String(product.categoryId ?? "")))
          return false;
        const grade = deriveGrade(product.articleCode || product.code || "");
        if (selectedGrades.length > 0 && !selectedGrades.includes(grade)) return false;
        return true;
      })
      .map((product) => ({
        value: productKey(product),
        label: localizedProductName(product, language),
      }))
      .sort((a, b) => a.label.localeCompare(b.label, locale));
  }, [activeCatalog, selectedProducts, selectedCategories, selectedGrades, language, locale]);
  return { gradeOptions, categoryOptions, catalogByKey, productOptions };
}
