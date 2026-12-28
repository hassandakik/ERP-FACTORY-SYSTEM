import type { StockItemActionPolicy } from "./useStockItemActionPolicy";
/**
 * The typed slices the Stock Items page passes between its feature hooks and
 * views. Each slice comes from one hook; views take only the slices they use.
 */
import type { ListPager } from "@/components/PaginationBar";
import type { MouseEvent } from "react";
import type { FilterStateAction } from "@/hooks/use-paginated-filter-state";
import type { ExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import type { Location, StockCategory, StockGrade, StockGroup, StockItem } from "./types";

export type StockCategoryFilter = number | "none" | null;

/** Search, filters and page (from `useStockItemsFilters`). */
export interface StockItemsFilterState {
  searchTerm: string;
  setSearchTerm: (next: FilterStateAction<string>) => void;
  debouncedSearch: string;
  headerFilterQuery: string;
  setHeaderFilterQuery: (next: string) => void;
  selectedGroupFilter: number | null;
  setSelectedGroupFilter: (next: FilterStateAction<number | null>) => void;
  selectedGradeFilter: number | null;
  setSelectedGradeFilter: (next: FilterStateAction<number | null>) => void;
  selectedCategoryFilter: StockCategoryFilter;
  setSelectedCategoryFilter: (next: FilterStateAction<StockCategoryFilter>) => void;
  resetFilters: () => void;
  hasActiveFilters: boolean;
  currentPage: number;
  setCurrentPage: (page: number) => void;
}

/** The items loaded so far and their load state (from `useStockItemsPage`). */
export interface StockItemsPage {
  displayItems: StockItem[];
  totalItems: number;
  totalPages: number;
  aliasMap: Map<number, string[]>;
  isLoading: boolean;
  isError: boolean;
  error: unknown;
  refetch: () => Promise<unknown>;
  /** Brings in the next page while scrolling. */
  pager: ListPager;
}

/** Groups, grades, categories and locations, with name lookups (from `useStockItemLookups`). */
export interface StockItemLookups {
  stockGroups: StockGroup[];
  stockGrades: StockGrade[];
  stockCategories: StockCategory[];
  locations: Location[];
  groupName: (stockGroupId: number | null) => string | null;
  gradeName: (gradeId: number | null) => string | null;
  categoryName: (categoryId: number | null) => string | null;
}

/** The checked items on the visible page (from `useStockItemSelection`). */
export interface StockItemSelection {
  selectedIds: number[];
  allPageSelected: boolean;
  selectAll: (checked: boolean) => void;
  selectItem: (id: number, checked: boolean) => void;
  clear: () => void;
}

/** What a list row can open. */
export interface StockItemRowActions {
  openDetails: (id: number, name: string) => void;
  openEdit: (id: number, event: MouseEvent) => void;
}

/** What the page header and Manage menu can open. */
export interface StockItemsToolbarActions {
  pilot?: StockItemActionPolicy;
  openAssignCategory: () => void;
  openDelete: () => void;
  openCreate: () => void;
  openImport: () => void;
  openAdjust: () => void;
  openManageGrades: () => void;
  openManageCategories: () => void;
}

/** The two workbook exports (from `useStockItemsExports`). */
export interface StockItemsExports {
  exportStockItems: () => Promise<void>;
  exportSalesHistory: () => Promise<void>;
  exporting: boolean;
}

/** What the table, grid and phone list views render from. */
export interface StockItemsListProps {
  page: StockItemsPage;
  filters: StockItemsFilterState;
  lookups: StockItemLookups;
  selection: StockItemSelection;
  rowActions: StockItemRowActions;
  recordChanges: ExistingRecordChangeAccess;
}
