import { Button } from "@/components/ui/button";
import { ErpMobileFilters } from "@/components/ui/erp-mobile-filters";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/page-state";
import { Grid2X2, Layers, List, Package, X } from "lucide-react";
import "./StockItemsModern.css";
import "./StockItemsTableAndTabs.css";
import { StockItemsDialogs } from "./StockItemsDialogs";
import { useStockItemsViewState, type StockItemsModel } from "./useStockItemsViewState";
import { StockItemsViewErpListTableSection } from "./StockItemsViewErpListTableSection";
import { StockItemsViewSection } from "./StockItemsViewSection";
import { StockItemsMobileList } from "./StockItemsMobileList";
import { stockItemHeaderFields } from "@shared/stockItemHeaderFilters";
import { StockItemsHeaderFilter } from "./StockItemsHeaderFilter";
import { StockItemsToolbar } from "./StockItemsToolbar";

export function StockItemsView(props: { stockItems: StockItemsModel }) {
  const {
    activeSelectFilterCount,
    aliasMap,
    allPageSelected,
    currentPage,
    debouncedSearch,
    displayItems,
    error,
    exportSalesHistory,
    exportToExcel,
    exportingStockItems,
    formatAmount,
    getCategoryName,
    getGradeName,
    getStockGroupName,
    handleEditClick,
    handleSelectAll,
    handleSelectItem,
    handleStockItemClick,
    hasActiveFilters,
    hideStockRates,
    isError,
    isLoading,
    recordChangeReason,
    recordChanges,
    refetch,
    refetchAllItems,
    resetFilters,
    searchControl,
    selectFilters,
    selectedCompany,
    selectedIds,
    setAdjustDialogOpen,
    setAssignCategoryDialogOpen,
    setCreateDialogOpen,
    setCurrentPage,
    setDeleteDialogOpen,
    setEditingCategoryId,
    setEditingGradeId,
    setImportDialogOpen,
    setManageCategoriesOpen,
    setManageGradesOpen,
    setNewCategoryName,
    setNewGradeName,
    setPendingCategoryId,
    setViewMode,
    stockCategories,
    stockGrades,
    stockItems,
    totalItems,
    totalPages,
    viewMode,
  } = useStockItemsViewState(props);

  return (
    <div className="stock-items-page flex flex-col gap-5 px-2 pb-5 sm:px-4 sm:py-4 md:px-6">
      <StockItemsToolbar
        selectedIds={selectedIds}
        setPendingCategoryId={setPendingCategoryId}
        setAssignCategoryDialogOpen={setAssignCategoryDialogOpen}
        recordChanges={recordChanges}
        recordChangeReason={recordChangeReason}
        setDeleteDialogOpen={setDeleteDialogOpen}
        setCreateDialogOpen={setCreateDialogOpen}
        setImportDialogOpen={setImportDialogOpen}
        refetchAllItems={refetchAllItems}
        setAdjustDialogOpen={setAdjustDialogOpen}
        exportToExcel={exportToExcel}
        exportingStockItems={exportingStockItems}
        exportSalesHistory={exportSalesHistory}
        setNewGradeName={setNewGradeName}
        setEditingGradeId={setEditingGradeId}
        setManageGradesOpen={setManageGradesOpen}
        setNewCategoryName={setNewCategoryName}
        setEditingCategoryId={setEditingCategoryId}
        setManageCategoriesOpen={setManageCategoriesOpen}
      />

      <div className="stock-items-metrics" aria-label="Stock items overview">
        <div className="stock-items-metric stock-items-metric-purple">
          <span className="stock-items-metric-icon">
            <Package className="h-6 w-6" aria-hidden="true" />
          </span>
          <div className="stock-items-metric-info">
            <span className="stock-items-metric-label">Total Items</span>
            <strong className="stock-items-metric-value" data-testid="stock-total-items">
              {totalItems.toLocaleString()}
            </strong>
          </div>
          <svg className="stock-items-sparkline" viewBox="0 0 160 52" fill="none" aria-hidden="true">
            <path
              d="M2 44 C24 42 27 12 51 21 S81 46 101 28 S133 7 158 4"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
        </div>
        <div className="stock-items-metric stock-items-metric-blue">
          <span className="stock-items-metric-icon">
            <Layers className="h-6 w-6" aria-hidden="true" />
          </span>
          <div className="stock-items-metric-info">
            <span className="stock-items-metric-label">Categories</span>
            <strong className="stock-items-metric-value" data-testid="stock-category-count">
              {stockCategories.length}
            </strong>
          </div>
          <svg className="stock-items-sparkline" viewBox="0 0 160 52" fill="none" aria-hidden="true">
            <path
              d="M2 44 C20 37 29 12 53 18 S85 39 110 24 S135 7 158 14"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
        </div>
      </div>

      <ErpMobileFilters
        label="Stock item filters"
        quick={<div className="flex">{searchControl}</div>}
        activeCount={activeSelectFilterCount}
        onClear={resetFilters}
        canClear={hasActiveFilters}
        data-testid="stock-items-filters"
      >
        {(layout) =>
          layout === "sheet" ? (
            selectFilters
          ) : (
            <div className="stock-items-filter-bar flex flex-wrap gap-2">
              {searchControl}
              {selectFilters}
              {hasActiveFilters && (
                <Button variant="outline" type="button" onClick={resetFilters} data-testid="button-reset-filters">
                  <X className="me-2 h-4 w-4" />
                  Reset filters
                </Button>
              )}
              <div className="stock-items-layout-switch" role="group" aria-label="Stock items layout">
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  aria-label="List view"
                  aria-pressed={viewMode === "list"}
                  onClick={() => setViewMode("list")}
                  data-testid="button-stock-list-view"
                  className={viewMode === "list" ? "stock-items-layout-active" : ""}
                >
                  <List className="h-4 w-4" />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  aria-label="Grid view"
                  aria-pressed={viewMode === "grid"}
                  onClick={() => setViewMode("grid")}
                  data-testid="button-stock-grid-view"
                  className={viewMode === "grid" ? "stock-items-layout-active" : ""}
                >
                  <Grid2X2 className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )
        }
      </ErpMobileFilters>

      <div
        className={viewMode === "list" ? "flex flex-wrap gap-1 md:hidden phone-land:flex" : "flex flex-wrap gap-1"}
        role="group"
        aria-label="Column filters"
      >
        {stockItemHeaderFields.map((field) => (
          <StockItemsHeaderFilter
            key={`${selectedCompany?.id}-${field}`}
            field={field}
            model={props.stockItems}
            surface="toolbar"
          />
        ))}
      </div>

      {isLoading ? (
        <div className="space-y-2">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      ) : isError ? (
        <ErrorState
          title="Could not load stock items"
          description={error instanceof Error ? error.message : "Stock items could not be loaded."}
          actionLabel="Try again"
          onAction={() => void refetch()}
          data-testid="stock-items-error"
        />
      ) : (
        <>
          {viewMode === "list" ? (
            <StockItemsViewErpListTableSection
              headerModel={props.stockItems}
              aliasMap={aliasMap}
              allPageSelected={allPageSelected}
              currentPage={currentPage}
              debouncedSearch={debouncedSearch}
              displayItems={displayItems}
              getCategoryName={getCategoryName}
              getGradeName={getGradeName}
              getStockGroupName={getStockGroupName}
              handleEditClick={handleEditClick}
              handleSelectAll={handleSelectAll}
              handleSelectItem={handleSelectItem}
              handleStockItemClick={handleStockItemClick}
              recordChangeReason={recordChangeReason}
              recordChanges={recordChanges}
              selectedCompany={selectedCompany}
              selectedIds={selectedIds}
              setCurrentPage={setCurrentPage}
              stockCategories={stockCategories}
              stockGrades={stockGrades}
              totalItems={totalItems}
              totalPages={totalPages}
            />
          ) : (
            <StockItemsViewSection
              aliasMap={aliasMap}
              currentPage={currentPage}
              debouncedSearch={debouncedSearch}
              displayItems={displayItems}
              getCategoryName={getCategoryName}
              getGradeName={getGradeName}
              getStockGroupName={getStockGroupName}
              handleEditClick={handleEditClick}
              handleSelectItem={handleSelectItem}
              handleStockItemClick={handleStockItemClick}
              recordChangeReason={recordChangeReason}
              recordChanges={recordChanges}
              selectedIds={selectedIds}
              setCurrentPage={setCurrentPage}
              totalItems={totalItems}
              totalPages={totalPages}
            />
          )}

          <StockItemsMobileList
            aliasMap={aliasMap}
            allPageSelected={allPageSelected}
            currentPage={currentPage}
            debouncedSearch={debouncedSearch}
            displayItems={displayItems}
            formatAmount={formatAmount}
            getCategoryName={getCategoryName}
            getGradeName={getGradeName}
            handleEditClick={handleEditClick}
            handleSelectAll={handleSelectAll}
            handleSelectItem={handleSelectItem}
            handleStockItemClick={handleStockItemClick}
            hideStockRates={hideStockRates}
            recordChangeReason={recordChangeReason}
            recordChanges={recordChanges}
            selectedIds={selectedIds}
            setCurrentPage={setCurrentPage}
            totalItems={totalItems}
            totalPages={totalPages}
          />
        </>
      )}

      <StockItemsDialogs stockItems={stockItems} />
    </div>
  );
}
