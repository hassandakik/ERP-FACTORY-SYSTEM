import { RETAIL_PRODUCTS_PAGE_PATH } from "@/lib/api/pagedListPaths";
import { useLoadedPages } from "@/hooks/use-loaded-pages";
import { appendReceiptFilters } from "./RetailReceiptFilterFields";
import { catalogQueryString } from "./retailCatalogQuery";
import { getJson, type RetailCatalogPage, type RetailProduct } from "./retailInventoryTypes";

/**
 * While a new filter loads, keep this company's current rows mounted (cards and
 * photos stay in place; catalogPending already marks the grid as updating).
 */
function keepCompanyPage<T>(companyKey: unknown) {
  return (previous: T | undefined, previousQuery?: { queryKey: readonly unknown[] }) =>
    previousQuery?.queryKey[2] === companyKey ? previous : undefined;
}

const catalogItems = (response: RetailCatalogPage) => response.items;
const catalogItemKey = (product: RetailProduct) => product.id;
const mergeCatalogItems = (first: RetailCatalogPage, items: RetailProduct[]): RetailCatalogPage => ({
  ...first,
  items,
});

export interface RetailCatalogPagesOptions {
  companyKey: number;
  enabled: boolean;
  page: number;
  setPage: (page: number) => void;
  /** Every filter and the sort. */
  values: Omit<Parameters<typeof catalogQueryString>[0], "page">;
  receiptFilters: Parameters<typeof appendReceiptFilters>[1];
}

/** The filtered product catalog, one page at a time as the reader goes down. */
export function useRetailCatalogPages(options: RetailCatalogPagesOptions) {
  const { companyKey, enabled, page, setPage, values, receiptFilters } = options;
  const params = (requestedPage: number) =>
    appendReceiptFilters(
      new URLSearchParams(catalogQueryString({ ...values, page: requestedPage })),
      receiptFilters
    ).toString();
  const query = useLoadedPages({
    page,
    onPageChange: setPage,
    scope: `${companyKey}|${params(1)}`,
    rowsOf: catalogItems,
    rowKey: catalogItemKey,
    merge: mergeCatalogItems,
    pageQuery: (requestedPage) => ({
      queryKey: ["retail-products", "page", companyKey, params(requestedPage)],
      queryFn: ({ signal }): Promise<RetailCatalogPage> =>
        getJson(`${RETAIL_PRODUCTS_PAGE_PATH}?${params(requestedPage)}`, signal),
      enabled,
      placeholderData: keepCompanyPage<RetailCatalogPage>(companyKey),
    }),
  });
  return {
    catalogPage: query.data,
    catalogParams: params(1),
    catalogPager: query.pager,
    catalogFailed: query.isError,
    isLoading: query.isLoading,
    // Bringing in more products leaves the ones on screen usable.
    isReplacing: query.isPlaceholderData || (query.isFetching && !query.loadMore.isPending),
    refetchCatalog: query.refetch,
  };
}
