import { useLoadedPages } from "@/hooks/use-loaded-pages";
import { erpCompanyDataKey, erpRequestUrl } from "@/erp-core/erpData";
import { API } from "@/lib/api/endpoints";
import { apiRequest } from "@/lib/queryClient";

interface StockItem {
  id: number;
  code: string;
  name: string;
  uom: string;
  stockGroupId: number | null;
  active: boolean;
}

interface PagedStockItems {
  data: StockItem[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

const stockItemsOf = (response: PagedStockItems) => response.data;
const stockItemKey = (item: StockItem) => item.id;
const mergeStockItems = (first: PagedStockItems, data: StockItem[]): PagedStockItems => ({ ...first, data });

export interface StockDirectoryOptions {
  companyId: number | undefined;
  enabled: boolean;
  search: string;
  headerFilters: string;
  page: number;
  pageSize: number;
  onPageChange: (page: number) => void;
}

/** The company's stock directory, one page at a time as the reader goes down. */
export function useStockDirectoryPages(options: StockDirectoryOptions) {
  const { companyId, enabled, search, headerFilters, page, pageSize, onPageChange } = options;
  return useLoadedPages({
    page,
    onPageChange,
    scope: JSON.stringify([companyId, search, headerFilters]),
    pageQuery: (requestedPage) => {
      const url = erpRequestUrl(API.stockQuery.directory.path, {
        page: requestedPage,
        pageSize,
        search: search || undefined,
        headerFilters: headerFilters || undefined,
      });
      return {
        queryKey: erpCompanyDataKey(url, companyId),
        queryFn: async (): Promise<PagedStockItems> => (await apiRequest("GET", url)).json(),
        enabled: enabled && companyId != null,
      };
    },
    rowsOf: stockItemsOf,
    rowKey: stockItemKey,
    merge: mergeStockItems,
  });
}
