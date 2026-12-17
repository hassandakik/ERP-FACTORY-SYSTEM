import { isAbortError } from "@/lib/abortError";

export function hasStockOtwFilters(
  searchTerm: string,
  selectedGrade: string,
  selectedCategory: string[],
  selectedSupplier: string[]
) {
  const hasActiveFilters =
    searchTerm !== "" || selectedGrade !== "all" || selectedCategory.length > 0 || selectedSupplier.length > 0;
  return hasActiveFilters;
}

export function sourceFailed(error: Error | null, enabled = true) {
  return Boolean(enabled && error && !isAbortError(error));
}
