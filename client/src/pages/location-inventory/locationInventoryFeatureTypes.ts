// Typed boundaries between the Location Inventory page's feature hooks and its views.
import type { Dispatch, SetStateAction } from "react";
import type { InventoryLocation, NegativeInventoryRow, StockGroupSummary } from "./locationInventoryTypes";

type Setter<T> = Dispatch<SetStateAction<T>>;

/** Opens a per-location dialog from a card or header button (the event is stopped first). */
export type OpenLocationDialog = (loc: InventoryLocation, e?: { stopPropagation: () => void }) => void;

export interface StockCategory {
  id: number;
  name: string;
  active: boolean;
}

/** Group/item search and category filters, plus the keyboard-selected item row. */
export interface LocationStockFilters {
  groupSearchTerm: string;
  setGroupSearchTerm: Setter<string>;
  groupCategoryFilter: string;
  setGroupCategoryFilter: Setter<string>;
  itemSearchTerm: string;
  setItemSearchTerm: Setter<string>;
  itemCategoryFilter: string[];
  setItemCategoryFilter: Setter<string[]>;
  selectedRowIndex: number;
  setSelectedRowIndex: Setter<number>;
}

/** Movement period (both dates set = opening/closing movement view) and the zero-stock toggle. */
export interface LocationPeriod {
  fromDate: string;
  setFromDate: Setter<string>;
  asOfDate: string;
  setAsOfDate: Setter<string>;
  showZeroStock: boolean;
  setShowZeroStock: Setter<boolean>;
}

/** Where the user is: overview, one location's groups, one group, or the location's flat item list. */
export interface LocationSelection {
  location: InventoryLocation | null;
  group: StockGroupSummary | null;
  setGroup: Setter<StockGroupSummary | null>;
  viewAllItems: boolean;
  setViewAllItems: Setter<boolean>;
  showAllStock: boolean;
  setShowAllStock: Setter<boolean>;
  showNegativeStock: boolean;
  setShowNegativeStock: Setter<boolean>;
  locationSearchTerm: string;
  setLocationSearchTerm: Setter<string>;
  /** Opens a location (or returns to the overview with null) and clears group/item browsing. */
  selectLocation: (loc: InventoryLocation | null) => void;
  /** Breadcrumb: back from a group or the flat list to the location's groups. */
  backToLocation: () => void;
  /** Swaps in a server-updated location when it is the one open. */
  replaceLocation: (updated: InventoryLocation) => void;
  /** Closes the open location without resetting filters (after a delete). */
  clearLocation: () => void;
}

export interface LocationDirectory {
  locations: InventoryLocation[];
  locationsLoading: boolean;
  categoriesList: StockCategory[];
  canManageWhatsapp: boolean;
  negativeStock: { rows: NegativeInventoryRow[]; loading: boolean; error: boolean };
}

/** What a user may do to the open/listed locations, and the dialog openers for it. */
export interface LocationRecordActions {
  canChangeExistingRecords: boolean;
  canManageWhatsapp: boolean;
  openRenameDialog: OpenLocationDialog;
  openWaGroupDialog: OpenLocationDialog;
  openDeleteDialog: () => void;
  openArchiveDialog: () => void;
}
