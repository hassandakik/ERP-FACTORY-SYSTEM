// Extracted from ./StockGroupsView.tsx to keep that module under the source-size cap.
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import { buildStockGroupOverviewExport, stockGroupOverviewColumns } from "./stockGroupOverviewHeaders";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { InventoryLocation as Location, StockGroupSummary } from "./locationInventoryTypes";
import type { AuthMe } from "@shared/apiTypes";
import { useErpPhoneLayout } from "@/hooks/use-erp-phone-layout";
import { SearchField } from "@/components/ui/search-field";
import type {
  LocationPeriod,
  LocationRecordActions,
  LocationStockFilters,
  StockCategory,
} from "./locationInventoryFeatureTypes";
import type { LocationStock } from "./useLocationStock";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { locationInventoryCatalog, locationInventoryText } from "@/i18n/catalog/location-inventory";

/** Stock-group totals and rows of the open location (from useLocationStock). */
export type StockGroupsViewStock = Pick<
  LocationStock,
  | "canViewCost"
  | "activeInventoryLoading"
  | "showMovement"
  | "stockGroups"
  | "filteredStockGroups"
  | "totalItems"
  | "totalQty"
  | "totalValue"
>;

export interface StockGroupsViewExports {
  handleExportInventory: () => void;
  handlePrintWithOption: (withCost: boolean) => void;
  handlePrintGroup: (group: { groupId: number | null; groupName: string }, withCost: boolean) => void;
}

export interface StockGroupsViewProps {
  selectedLocationLocal: Location;
  posUser?: AuthMe;
  stock: StockGroupsViewStock;
  filters: Pick<
    LocationStockFilters,
    "groupSearchTerm" | "setGroupSearchTerm" | "groupCategoryFilter" | "setGroupCategoryFilter" | "setItemSearchTerm"
  > & { setItemCategoryFilter: (cats: string[]) => void };
  period: Pick<LocationPeriod, "showZeroStock" | "setShowZeroStock">;
  /** canChangeExistingRecords false (read-only roles) hides rename, WhatsApp settings and delete. */
  actions: Pick<
    LocationRecordActions,
    "canManageWhatsapp" | "canChangeExistingRecords" | "openRenameDialog" | "openWaGroupDialog" | "openDeleteDialog"
  >;
  exports: StockGroupsViewExports;
  formatAmount: (n: number) => string;
  categoriesList: StockCategory[];
  setViewAllItems: (v: boolean) => void;
  setSelectedGroup: (g: StockGroupSummary | null) => void;
}

const DESKTOP_CATEGORY_TRIGGER_CLASS =
  "h-10 w-52 rounded-xl border-violet-200/80 bg-background/90 shadow-sm dark:border-violet-500/25 dark:bg-slate-950/40";

export function useStockGroupsViewState({
  selectedLocationLocal,
  posUser,
  stock,
  filters,
  period,
  actions,
  exports,
  formatAmount,
  categoriesList,
  setViewAllItems,
  setSelectedGroup,
}: StockGroupsViewProps) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  const {
    canViewCost,
    activeInventoryLoading,
    showMovement,
    stockGroups,
    filteredStockGroups: baseGroups,
    totalItems,
    totalQty,
    totalValue,
  } = stock;
  const { groupSearchTerm, setGroupSearchTerm, groupCategoryFilter, setGroupCategoryFilter } = filters;
  const { setItemSearchTerm, setItemCategoryFilter } = filters;
  const { showZeroStock, setShowZeroStock } = period;
  const { canManageWhatsapp, canChangeExistingRecords, openRenameDialog, openWaGroupDialog } = actions;
  const { handleExportInventory, handlePrintWithOption, handlePrintGroup } = exports;
  const setDeleteDialogOpen = (open: boolean) => {
    if (open) actions.openDeleteDialog();
  };
  const canManageLocation = !posUser && canChangeExistingRecords;
  const whatsappTitle = getWhatsappTitle(selectedLocationLocal);
  const isPhone = useErpPhoneLayout();
  const showHeaderMenus = !showMovement && !activeInventoryLoading;
  const scope = JSON.stringify([selectedLocationLocal.id, showMovement]);
  const headers = useLoadedTableColumnMenus(
    showHeaderMenus ? baseGroups : [],
    stockGroupOverviewColumns,
    scope,
    "stock-group-overview"
  );
  const filteredStockGroups = showHeaderMenus ? headers.filteredRows : baseGroups;

  const openGroup = (g: StockGroupSummary) => {
    setSelectedGroup(g);
    setItemSearchTerm("");
    setItemCategoryFilter([]);
  };

  const groupExportMenu = (g: StockGroupSummary) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7"
          aria-label={t("location-inventory.exportPdf")}
          data-testid={`button-export-group-${g.groupId}`}
        >
          <Printer className="h-3.5 w-3.5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {canViewCost && (
          <DropdownMenuItem
            onClick={() => handlePrintGroup({ groupId: g.groupId, groupName: g.groupName }, true)}
            data-testid={`menu-export-group-pdf-cost-${g.groupId}`}
          >
            <Printer className="h-4 w-4 me-2" /> {t("location-inventory.exportPdfWithCost")}
          </DropdownMenuItem>
        )}
        <DropdownMenuItem
          onClick={() => handlePrintGroup({ groupId: g.groupId, groupName: g.groupName }, false)}
          data-testid={`menu-export-group-pdf-nocost-${g.groupId}`}
        >
          <Printer className="h-4 w-4 me-2" /> {t("location-inventory.exportPdfWithoutCost")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
  const resolveGroupSearchControls = () => (
    <div className="flex items-center gap-2 flex-wrap">
      <SearchField
        placeholder={t("location-inventory.searchStockGroupsBy")}
        value={groupSearchTerm}
        onValueChange={setGroupSearchTerm}
        wrapperClassName={isPhone ? "w-full" : "min-w-[220px] flex-[1_1_320px] max-w-xl"}
        className="h-10 rounded-xl border-violet-200/80 bg-background/90 shadow-sm focus-visible:ring-violet-500/30 dark:border-violet-500/25 dark:bg-slate-950/40"
        data-testid="input-group-search"
      />
      <Select value={groupCategoryFilter || "all"} onValueChange={(v) => setGroupCategoryFilter(v === "all" ? "" : v)}>
        <SelectTrigger
          className={isPhone ? "h-10 w-full rounded-xl" : DESKTOP_CATEGORY_TRIGGER_CLASS}
          aria-label={t("location-inventory.category")}
          data-testid="select-category-filter"
        >
          <SelectValue placeholder={t("location-inventory.allCategories")} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">{t("location-inventory.allCategories")}</SelectItem>
          <SelectItem value="none">{t("location-inventory.uncategorized")}</SelectItem>
          {categoriesList.map((cat) => (
            <SelectItem key={cat.id} value={String(cat.id)}>
              {cat.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {showHeaderMenus && headers.active && (
        <Button type="button" variant="outline" onClick={headers.clear}>
          {t("location-inventory.clearColumnFilters")}
        </Button>
      )}
      {showHeaderMenus && !posUser && (
        <StockGroupsExportMenu
          selectedLocationLocal={selectedLocationLocal}
          filteredStockGroups={filteredStockGroups}
        />
      )}
    </div>
  );
  const groupSearchControls = resolveGroupSearchControls();

  const emptyMessage =
    showHeaderMenus && headers.active
      ? t("location-inventory.noGroupsMatchThe")
      : groupSearchTerm
        ? t("location-inventory.noGroupsMatchYour")
        : showZeroStock
          ? t("location-inventory.noStockItemsFound")
          : t("location-inventory.noItemsWithStock");
  return {
    activeInventoryLoading,
    canManageLocation,
    canManageWhatsapp,
    canViewCost,
    emptyMessage,
    filteredStockGroups,
    formatAmount,
    groupExportMenu,
    groupSearchControls,
    renderGroupHeader: showHeaderMenus ? headers.render : undefined,
    headerFiltersActive: showHeaderMenus && headers.active,
    handleExportInventory,
    handlePrintWithOption,
    isPhone,
    openGroup,
    openRenameDialog,
    openWaGroupDialog,
    selectedLocationLocal,
    setDeleteDialogOpen,
    setItemSearchTerm,
    setShowZeroStock,
    setViewAllItems,
    showZeroStock,
    stockGroups,
    totalItems,
    totalQty,
    totalValue,
    whatsappTitle,
  };
}

function StockGroupsExportMenu({
  selectedLocationLocal,
  filteredStockGroups,
}: {
  selectedLocationLocal: Location;
  filteredStockGroups: StockGroupSummary[];
}) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  return (
    <RowsExportMenu
      title={t("location-inventory.displayedStockGroupsNo", { name: selectedLocationLocal.name })}
      resource="erp.inventory"
      {...buildStockGroupOverviewExport(filteredStockGroups)}
      disabled={!filteredStockGroups.length}
      data-testid="button-export-filtered-stock-groups"
    />
  );
}

function getWhatsappTitle(selectedLocationLocal: Location) {
  return selectedLocationLocal.whatsappGroupChatId && selectedLocationLocal.whatsappStockReportsEnabled
    ? locationInventoryText("location-inventory.whatsappStockReportsEnabled", {
        value: selectedLocationLocal.whatsappGroupName ? `: ${selectedLocationLocal.whatsappGroupName}` : "",
      })
    : selectedLocationLocal.whatsappGroupChatId
      ? locationInventoryText("location-inventory.whatsappGroupLinkedBut", {
          value: selectedLocationLocal.whatsappGroupName ? `: ${selectedLocationLocal.whatsappGroupName}` : "",
        })
      : locationInventoryText("location-inventory.linkWhatsappGroupFor");
}
