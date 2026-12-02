import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { companyQueryKey } from "@/lib/companyQueryScope";
import type { Proforma } from "./factoryproformas/types";
import type { OrderDetail } from "./factoryinvoicedetail/types";
import {
  compareDocument,
  numberOrNull,
  proformaLine,
  type CatalogPrice,
  type ComparisonKind,
} from "./factoryDocumentPriceComparison";

export async function readComparisonJson<T>(url: string, signal: AbortSignal): Promise<T> {
  // Bound each request and distinguish a timeout from a React Query cancellation.
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (signal.aborted) cancel();
  else signal.addEventListener("abort", cancel, { once: true });
  const timer = setTimeout(cancel, 25000);
  try {
    const response = await fetch(url, { credentials: "include", cache: "no-store", signal: controller.signal });
    if (!response.ok) throw new Error(`Unable to load comparison data (HTTP ${response.status}).`);
    return await response.json();
  } catch (error) {
    if (controller.signal.aborted && !signal.aborted) {
      throw new Error("Comparison request timed out. Refresh prices to retry.", { cause: error });
    }
    if (!signal.aborted && error instanceof Error && error.name === "AbortError") {
      throw new Error("Comparison request was interrupted. Refresh prices to retry.", { cause: error });
    }
    throw error;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", cancel);
  }
}

async function loadComparisonReport(
  kind: ComparisonKind,
  id: number,
  companyId: number | undefined,
  signal: AbortSignal
) {
  const path = kind === "proforma" ? "customer-proformas" : "customer-orders";
  const [document, catalog] = await Promise.all([
    readComparisonJson<Proforma | OrderDetail>(`/api/factory/${path}/${id}`, signal),
    readComparisonJson<CatalogPrice[]>("/api/factory/bale-products?profile=picker", signal),
  ]);
  if (
    document.companyId !== companyId ||
    document.id !== id ||
    !Array.isArray(document.lines) ||
    !Array.isArray(catalog)
  ) {
    throw new Error("Comparison data does not match the selected company or document.");
  }
  const lines =
    "name" in document
      ? document.lines.map(proformaLine)
      : document.lines.map((line) => ({
          articleCode: line.articleCode,
          name: line.baleName,
          quantity: numberOrNull(line.qty),
          documentAmount: numberOrNull(line.totalPrice),
        }));
  return {
    ...compareDocument(lines, catalog),
    label: "name" in document ? document.name : document.invoiceNumber || `#${id}`,
    comparedAt: new Date().toISOString(),
  };
}

const SNAPSHOT_QUERY = {
  staleTime: 60_000,
  refetchOnMount: true,
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
  refetchInterval: false,
  retry: false,
} as const;

/** Settings, category names and the comparison snapshot for one document. */
export function useComparisonQueries(kind: ComparisonKind, id: number, access: ComparisonAccess) {
  const { allowed, companyId, pending } = access;
  const settings = useQuery({
    queryKey: companyQueryKey("factory-document-comparison-settings", companyId),
    queryFn: ({ signal }) => readComparisonJson<{ hideSellingPrice?: boolean }>("/api/factory/settings", signal),
    enabled: allowed,
    ...SNAPSHOT_QUERY,
  });
  const priceVisible = allowed && settings.isSuccess && settings.data.hideSellingPrice !== true;
  const categories = useQuery({
    queryKey: companyQueryKey("factory-document-comparison-categories", companyId),
    queryFn: ({ signal }) => readComparisonJson<{ id: number; name: string }[]>("/api/factory/categories", signal),
    enabled: priceVisible,
    staleTime: 60_000,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const categoryNames = useMemo(
    () => new Map((Array.isArray(categories.data) ? categories.data : []).map((c) => [String(c.id), c.name] as const)),
    [categories.data]
  );
  const report = useQuery({
    // This is a composite, explicitly refreshed snapshot, not a live API family.
    // Keep it out of broad factory transactional invalidation/polling.
    queryKey: companyQueryKey("factory-document-price-comparison", companyId, kind, id),
    enabled: priceVisible && Number.isSafeInteger(id) && id > 0,
    gcTime: 5 * 60_000,
    ...SNAPSHOT_QUERY,
    queryFn: ({ signal }) => loadComparisonReport(kind, id, companyId, signal),
  });
  // Do not replace the report with a loading screen during a background fetch.
  const data = priceVisible && !report.isError ? report.data : undefined;
  const loading =
    pending ||
    (allowed && settings.isPending && settings.isFetching) ||
    (priceVisible && !data && report.isPending && report.isFetching);
  const refresh = async () => {
    if (!allowed) return;
    if (!priceVisible) {
      await settings.refetch();
      return; // A successful settings read enables the report query automatically.
    }
    await report.refetch({ cancelRefetch: false });
  };
  return { settings, categories, categoryNames, report, priceVisible, data, loading, refresh };
}

export interface ComparisonAccess {
  allowed: boolean;
  companyId: number | undefined;
  pending: boolean;
}
