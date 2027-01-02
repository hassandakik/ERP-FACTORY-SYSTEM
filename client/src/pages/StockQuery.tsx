import type { Company } from "@/contexts/CompanyContext";
import { searchAny } from "@shared/searchNormalization";
import { useState, useEffect } from "react";
import { useDebounce } from "@/hooks/use-debounce";
import { useQuery } from "@tanstack/react-query";
import { useAppMode } from "@/contexts/AppModeContext";
import { useLocation, useSearch } from "wouter";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/page-state";
import { QuietPageHeader } from "@/components/QuietPageHeader";
import { NoStockItems, StockQuerySkeleton, StockResultCount } from "./stock-query/StockQueryStates";
import { useStockDetailsBeside } from "./stock-query/useStockDetailsBeside";
import { PhoneFilterRow } from "@/components/ui/phone-filter-row";
import { useCompany } from "@/contexts/CompanyContext";
import { ErpListFilters, ErpListPagination, useErpServerPagination } from "@/erp-core";
import { useStockDirectoryPages } from "./stock-query/useStockDirectoryPages";
import { StockQueryResults } from "./stock-query/StockQueryResults";
import { StockQueryHeaderFilter } from "./stock-query/StockQueryHeaderFilter";
import { stockQueryDirectoryFields } from "@shared/stockQueryDirectoryHeaders";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockQueryCatalog, stockQueryText } from "@/i18n/catalog/stock-query";

interface FactoryBaleProduct {
  id: number;
  code: string;
  name: string;
  articleCode: string | null;
  active: boolean;
}

export default function StockQuery({ directoryOnly = false }: { directoryOnly?: boolean } = {}) {
  const { t } = useModuleTranslation(stockQueryCatalog);
  const appMode = useAppMode();
  const { selectedCompany } = useCompany();
  const isFactory = appMode === "factory";
  const search = useSearch();
  const initialQ = new URLSearchParams(search).get("q") || "";
  const [searchTerm, setSearchTerm] = useState(initialQ);
  const debouncedSearch = useDebounce(searchTerm, 300);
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

  useEffect(() => setHeaderFiltersState(""), [selectedCompany?.id, selectedCompany?.role, appMode]);
  const {
    data: pagedStockItems,
    isLoading: erpLoading,
    isError: erpError,
    refetch: refetchErp,
    loadMore,
  } = useStockDirectoryPages({
    companyId: selectedCompany?.id,
    enabled: !isFactory,
    search: debouncedSearch.trim(),
    headerFilters,
    page: currentPage,
    pageSize,
    onPageChange: setCurrentPage,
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

  const details = useStockDetailsBeside({
    offered: presentation.detailsBeside,
    scope: `${selectedCompany?.id}:${appMode}`,
    openItem: presentation.onItemClick,
  });

  const hasSearch = debouncedSearch.trim().length > 0;
  const totalResults = isFactory ? items.length : (pagedStockItems?.total ?? 0);

  const renderStockQueryResults = () =>
    isError ? (
      <ErrorState onAction={() => void refetch()} actionLabel={t("stock-query.tryAgain")} className="py-20" />
    ) : items.length === 0 && (isFactory || !headerFilters) ? (
      <NoStockItems hasSearch={hasSearch} />
    ) : (
      <>
        <StockQueryResults
          items={items}
          companyId={selectedCompany?.id}
          showDensityControl={!isFactory}
          onItemClick={details.onItemClick}
          selectedId={details.selectedId}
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
            loadMore={loadMore}
          />
        ) : null}
      </>
    );
  return (
    <div className="flex flex-col gap-4 sm:p-4 md:p-6">
      <QuietPageHeader title={t("stock-query.stockQuery")} subtitle={presentation.subtitle} />
      <ErpListFilters
        search={searchTerm}
        onSearchChange={(value) => {
          setSearchTerm(value);
          resetPage();
        }}
        searchPlaceholder={t("stock-query.searchByCodeOr")}
        searchTestId="input-stock-search"
        searchAutoFocus
        searchWrapperClassName="sm:max-w-md"
      />
      {!isFactory && (
        <StockQueryHeaderFilters
          headerFilters={headerFilters}
          setHeaderFilters={setHeaderFilters}
          selectedCompany={selectedCompany}
          debouncedSearch={debouncedSearch}
        />
      )}

      <StockResultCount
        isLoading={isLoading}
        itemCount={items.length}
        hasSearch={hasSearch}
        totalResults={totalResults}
        debouncedSearch={debouncedSearch}
      />
      <div className={details.layoutClassName}>
        <div className="min-w-0 space-y-3">{isLoading ? <StockQuerySkeleton /> : renderStockQueryResults()}</div>
        {details.panel}
      </div>
    </div>
  );
}

function stockQueryPresentation(
  directoryOnly: boolean,
  navigate: ReturnType<typeof useLocation>[1],
  isFactory: boolean,
  companyType: string | undefined
) {
  if (directoryOnly)
    return { subtitle: stockQueryText("stock-query.stockItemDirectory"), detailsBeside: false, onItemClick: undefined };
  return {
    subtitle: stockQueryText("stock-query.clickAnyItemTo"),
    detailsBeside: !isFactory,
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

function StockQueryHeaderFilters({
  headerFilters,
  setHeaderFilters,
  selectedCompany,
  debouncedSearch,
}: {
  headerFilters: string;
  setHeaderFilters: (value: string) => void;
  selectedCompany: Company | null;
  debouncedSearch: string;
}) {
  const { t } = useModuleTranslation(stockQueryCatalog);
  return (
    <>
      <PhoneFilterRow
        className="rounded-lg border bg-card p-2 md:hidden phone-land:flex"
        role="toolbar"
        aria-label={t("stock-query.stockQueryColumnControls")}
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
      </PhoneFilterRow>
      {headerFilters && (
        <Button type="button" variant="outline" size="sm" className="self-start" onClick={() => setHeaderFilters("")}>
          {t("stock-query.clearAllColumnFilters")}
        </Button>
      )}
    </>
  );
}
