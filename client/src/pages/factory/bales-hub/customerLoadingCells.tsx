import { formatNumber } from "../shared/customerLoadingFormat";
import type { CustomerLoadingProduct } from "@/pages/factory/bales-hub/customerLoadingTypes";
import type { ColumnKey } from "@/pages/factory/bales-hub/customerLoadingTypes";
import type { UseQueryResult } from "@tanstack/react-query";
import type { V5Data } from "@/pages/factory/factorystockallocationv5/types";

export function renderQuantity(availableStock: number | null, stockAllocationQuery: UseQueryResult<V5Data, Error>) {
  return (
    <td
      className={`px-4 py-3 text-end font-medium tabular-nums ${availableStock !== null && availableStock < 0 ? "text-destructive" : ""}`}
    >
      {stockAllocationQuery.isLoading ? "…" : availableStock === null ? "—" : formatNumber(availableStock)}
    </td>
  );
}

export function renderArabicName(isColumnVisible: (key: ColumnKey) => boolean, product: CustomerLoadingProduct) {
  return (
    isColumnVisible("arabicName") && (
      <td className="px-4 py-3 text-end" dir="rtl">
        {product.nameAr || "—"}
      </td>
    )
  );
}

export function renderArticleCode(isColumnVisible: (key: ColumnKey) => boolean, product: CustomerLoadingProduct) {
  return (
    isColumnVisible("articleCode") && (
      <td className="whitespace-nowrap px-4 py-3 font-mono text-xs">{product.articleCode || product.code}</td>
    )
  );
}
