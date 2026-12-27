import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { companyQueryKey } from "@/lib/companyQueryScope";
import type { Proforma } from "../factory-proformas/types";
import type { OrderDetail } from "../factoryinvoicedetail/types";
import {
  compareDocument,
  numberOrNull,
  proformaLine,
  type CatalogPrice,
  type ComparisonKind,
} from "./factoryDocumentPriceComparison";
import { API } from "@/lib/api/endpoints";
import { factoryContainersText } from "@/i18n/catalog/factory-containers";

export async function readComparisonJson<T>(url: string, signal: AbortSignal): Promise<T> {
  // Bound each request and distinguish a timeout from a React Query cancellation.
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (signal.aborted) cancel();
  else signal.addEventListener("abort", cancel, { once: true });
  const timer = setTimeout(cancel, 25000);
  try {
    const response = await fetch(url, { credentials: "include", cache: "no-store", signal: controller.signal });
    if (!response.ok)
      throw new Error(
        factoryContainersText("factory-containers.unableToLoadComparison3", { status: String(response.status) })
      );
    return await response.json();
  } catch (error) {
    if (controller.signal.aborted && !signal.aborted) {
      throw new Error(factoryContainersText("factory-containers.comparisonRequestTimedOutRefresh"), { cause: error });
    }
    if (!signal.aborted && error instanceof Error && error.name === "AbortError") {
      throw new Error(factoryContainersText("factory-containers.comparisonRequestWasInterruptedRefresh"), {
        cause: error,
      });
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
  const profile = `?profile=price-comparison&comparisonKind=${kind}`;
  const [document, catalog] = await Promise.all([
    readComparisonJson<Proforma | OrderDetail>(`/api/factory/${path}/${id}${profile}`, signal),
    readComparisonJson<CatalogPrice[]>(`/api/factory/bale-products${profile}`, signal),
  ]);
  if (
    document.companyId !== companyId ||
    document.id !== id ||
    !Array.isArray(document.lines) ||
    !Array.isArray(catalog) ||
    catalog.some((row) => row.companyId !== companyId)
  ) {
    throw new Error(factoryContainersText("factory-containers.comparisonDataDoesNot"));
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

function categoryNameMap(categories: unknown) {
  const list = Array.isArray(categories) ? (categories as { id: number; name: string }[]) : [];
  return new Map(list.map((c) => [String(c.id), c.name] as const));
}

type FetchState = { isPending: boolean; isFetching: boolean };
function comparisonLoading(
  access: ComparisonAccess,
  settings: FetchState,
  awaitingReport: boolean,
  report: FetchState
) {
  if (access.pending) return true;
  if (access.allowed && settings.isPending && settings.isFetching) return true;
  return awaitingReport && report.isPending && report.isFetching;
}

async function refreshComparison(
  allowed: boolean,
  priceVisible: boolean,
  settings: { refetch: () => Promise<unknown> },
  report: { refetch: (options: { cancelRefetch: boolean }) => Promise<unknown> }
) {
  if (!allowed) return;
  if (!priceVisible) {
    await settings.refetch();
    return; // A successful settings read enables the report query automatically.
  }
  await report.refetch({ cancelRefetch: false });
}

const SNAPSHOT_QUERY = {
  staleTime: 0,
  refetchOnMount: "always",
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
  refetchInterval: false,
  retry: false,
} as const;

/** Settings, category names and the comparison snapshot for one document. */
export function useComparisonQueries(kind: ComparisonKind, id: number, access: ComparisonAccess) {
  const { allowed, companyId } = access;
  const settings = useQuery({
    queryKey: companyQueryKey("factory-document-comparison-settings", companyId),
    queryFn: ({ signal }) => readComparisonJson<{ hideSellingPrice?: boolean }>(API.factory.settings.path, signal),
    enabled: allowed,
    ...SNAPSHOT_QUERY,
  });
  const priceVisible = allowed && settings.isSuccess && settings.data.hideSellingPrice !== true;
  const categories = useQuery({
    queryKey: companyQueryKey("factory-document-comparison-categories", companyId),
    queryFn: ({ signal }) => readComparisonJson<{ id: number; name: string }[]>(API.factory.categories.path, signal),
    enabled: priceVisible,
    staleTime: 60_000,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const categoryNames = useMemo(() => categoryNameMap(categories.data), [categories.data]);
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
  const loading = comparisonLoading(access, settings, priceVisible && !data, report);
  const refresh = () => refreshComparison(allowed, priceVisible, settings, report);
  return { settings, categories, categoryNames, report, priceVisible, data, loading, refresh };
}

export interface ComparisonAccess {
  allowed: boolean;
  companyId: number | undefined;
  pending: boolean;
}
