import { searchAny } from "@shared/searchNormalization";
import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAppMode } from "@/contexts/AppModeContext";
import { useLocation, useSearch } from "wouter";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/page-state";
import { Search } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { useCompany } from "@/contexts/CompanyContext";
import { ErpListFilters, ErpListPagination, formatErpNumber, useErpServerPagination } from "@/erp-core";
import { erpRequestUrl, erpCompanyDataKey } from "@/erp-core/erpData";
import { StockQueryResults } from "./stock-query/StockQueryResults";
import { StockQueryHeaderFilter } from "./stock-query/StockQueryHeaderFilter";
import { stockQueryDirectoryFields } from "@shared/stockQueryDirectoryHeaders";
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

interface FactoryBaleProduct {
  id: number;
  code: string;
  name: string;
  articleCode: string | null;
  active: boolean;
}

interface PagedStockItems {
  data: StockItem[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export default function StockQuery({ directoryOnly = false }: { directoryOnly?: boolean } = {}) {
  const appMode = useAppMode();
  const { selectedCompany } = useCompany();
  const isFactory = appMode === "factory";
  const search = useSearch();
  const initialQ = new URLSearchParams(search).get("q") || "";
  const [searchTerm, setSearchTerm] = useState(initialQ);
  const [debouncedSearch, setDebouncedSearch] = useState(initialQ);
  const [headerFilters, setHeaderFiltersState] = useState("");
  const setHeaderFilters = (value: string) => {
    setHeaderFiltersState(value);
    resetPage();
  };
  const {
    page: currentPage,
    pageSize,
    onPageChange: setCurrentPage,
    resetPage,
  } = useErpServerPagination({
    companyId: selectedCompany?.id,
    filterKey: `${debouncedSearch}:${headerFilters}`,
    pageSize: 100,
  });
  const [, navigate] = useLocation();

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchTerm), 300);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  useEffect(() => setHeaderFiltersState(""), [selectedCompany?.id, selectedCompany?.role, appMode]);
  const buildStockQueryParams = () => ({
    page: currentPage,
    pageSize,
    search: debouncedSearch.trim() || undefined,
    headerFilters: headerFilters || undefined,
  });
  const stockQueryUrl = erpRequestUrl("/api/stock-query/directory", buildStockQueryParams());

  const {
    data: pagedStockItems,
    isLoading: erpLoading,
    isError: erpError,
    refetch: refetchErp,
  } = useQuery<PagedStockItems>({
    queryKey: erpCompanyDataKey(stockQueryUrl, selectedCompany?.id),
    queryFn: async () => {
      const res = await apiRequest("GET", stockQueryUrl);
      return res.json();
    },
    enabled: !isFactory && selectedCompany?.id != null,
  });

  const {
    data: factoryProducts = [],
    isLoading: factoryLoading,
    isError: factoryError,
    refetch: refetchFactory,
  } = useQuery<FactoryBaleProduct[]>({
    queryKey: [API.factory.baleProducts.path],
    enabled: isFactory,
  });

  const isLoading = isFactory ? factoryLoading : erpLoading;
  const isError = isFactory ? factoryError && factoryProducts.length === 0 : erpError && !pagedStockItems;
  const refetch = isFactory ? refetchFactory : refetchErp;

  // Server pagination never slices the returned page locally.
  // If a filtered result set shrinks, recover the last valid page.
  useEffect(() => {
    if (isFactory || !pagedStockItems || currentPage <= Math.max(1, pagedStockItems.totalPages)) return;
    setCurrentPage(Math.max(1, pagedStockItems.totalPages));
  }, [currentPage, isFactory, pagedStockItems, setCurrentPage]);

  const items = isFactory
    ? factoryProducts
        .filter((p) => !debouncedSearch.trim() || searchAny(debouncedSearch, p.name, p.articleCode, p.code))
        .map((p) => ({ id: p.id, code: p.articleCode || p.code, name: p.name, active: p.active }))
    : (pagedStockItems?.data ?? []).map((p) => ({ id: p.id, code: p.code, name: p.name, active: p.active }));

  const presentation = stockQueryPresentation(directoryOnly, navigate, isFactory, selectedCompany?.companyType);

  const hasSearch = debouncedSearch.trim().length > 0;
  const totalResults = isFactory ? items.length : (pagedStockItems?.total ?? 0);

  const renderStockQueryResults = () =>
    isError ? (
      <ErrorState onAction={() => void refetch()} actionLabel="Try again" className="py-20" />
    ) : items.length === 0 && (isFactory || !headerFilters) ? (
      <EmptyState
        icon={Search}
        title={hasSearch ? "No items match your search" : "Search for a stock item to get started"}
        description={hasSearch ? "Try a different name or code" : undefined}
        className="py-20"
      />
    ) : (
      <>
        <StockQueryResults
          items={items}
          companyId={selectedCompany?.id}
          showDensityControl={!isFactory}
          onItemClick={presentation.onItemClick}
          renderHeader={(field) => (
            <StockQueryHeaderFilter
              field={field}
              encoded={headerFilters}
              setEncoded={setHeaderFilters}
              companyId={selectedCompany?.id}
              search={debouncedSearch}
              surface="table"
            />
          )}
        />
        {!isFactory && pagedStockItems ? (
          <ErpListPagination
            page={currentPage}
            totalPages={pagedStockItems.totalPages}
            totalItems={pagedStockItems.total}
            pageSize={pageSize}
            onPageChange={setCurrentPage}
          />
        ) : null}
      </>
    );
  return (
    <div className="flex flex-col gap-4 sm:p-4 md:p-6">
      {/* ── Header + Search ── */}
      <PageHeader title="Stock Query" subtitle={presentation.subtitle} />
      <ErpListFilters
        search={searchTerm}
        onSearchChange={(value) => {
          setSearchTerm(value);
          resetPage();
        }}
        searchPlaceholder="Search by code or name..."
        searchTestId="input-stock-search"
        searchAutoFocus
        searchWrapperClassName="sm:max-w-md"
      />
      {!isFactory && (
        <div
          className="flex flex-wrap gap-1 rounded-lg border bg-card p-2 md:hidden phone-land:flex"
          role="toolbar"
          aria-label="Stock Query column controls"
        >
          {stockQueryDirectoryFields.map((field) => (
            <StockQueryHeaderFilter
              key={field}
              field={field}
              encoded={headerFilters}
              setEncoded={setHeaderFilters}
              companyId={selectedCompany?.id}
              search={debouncedSearch}
              surface="toolbar"
            />
          ))}
        </div>
      )}

      {!isFactory && headerFilters && (
        <Button type="button" variant="outline" size="sm" className="self-start" onClick={() => setHeaderFilters("")}>
          Clear all column filters
        </Button>
      )}

      <StockResultCount
        isLoading={isLoading}
        itemCount={items.length}
        hasSearch={hasSearch}
        totalResults={totalResults}
        debouncedSearch={debouncedSearch}
      />
      {/* ── Table ── */}
      {isLoading ? (
        <div className="border rounded-xl overflow-hidden">
          <div className="bg-muted/40 border-b h-11" />
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="flex items-center gap-4 px-4 py-3 border-b last:border-0">
              <Skeleton className="h-4 w-20" />
              <Skeleton className="h-4 flex-1" />
              <Skeleton className="h-5 w-14 rounded-full" />
            </div>
          ))}
        </div>
      ) : (
        renderStockQueryResults()
      )}
    </div>
  );
}

function stockQueryPresentation(
  directoryOnly: boolean,
  navigate: ReturnType<typeof useLocation>[1],
  isFactory: boolean,
  companyType: string | undefined
) {
  if (directoryOnly) return { subtitle: "Stock item directory", onItemClick: undefined };
  return {
    subtitle: "Click any item to view purchase history, sales, and inventory",
    onItemClick: (item: { id: number }) =>
      navigate(
        isFactory
          ? `/factory/stock-query/${item.id}`
          : companyType === "properties"
            ? `/properties/stock-query/${item.id}`
            : `/stock-query/${item.id}`
      ),
  };
}

function StockResultCount({
  isLoading,
  itemCount,
  hasSearch,
  totalResults,
  debouncedSearch,
}: {
  isLoading: boolean;
  itemCount: number;
  hasSearch: boolean;
  totalResults: number;
  debouncedSearch: string;
}) {
  return (
    !isLoading &&
    (itemCount > 0 || hasSearch) && (
      <p className="text-sm text-muted-foreground">
        {hasSearch
          ? `${formatErpNumber(totalResults, 0)} item${totalResults !== 1 ? "s" : ""} match "${debouncedSearch}"`
          : `${formatErpNumber(totalResults, 0)} item${totalResults !== 1 ? "s" : ""}`}
      </p>
    )
  );
}
