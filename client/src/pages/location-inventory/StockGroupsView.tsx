import { List, Eye, Printer, Trash2, FileSpreadsheet, MessageCircle, Pencil } from "lucide-react";
import {
  ErpMobileActionsMenu,
  ErpMobileRecordCard,
  ErpMobileRecordList,
  ErpMobileSummaryGrid,
} from "@/components/ui/erp-mobile-records";
import { PhoneFilterRow } from "@/components/ui/phone-filter-row";
import { useStockGroupsViewState, type StockGroupsViewProps } from "./useStockGroupsViewState";
import { formatStockGroupQuantity, stockGroupOverviewColumns } from "./stockGroupOverviewHeaders";
import { StockGroupsViewContent } from "./StockGroupsViewContent";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { locationInventoryCatalog } from "@/i18n/catalog/location-inventory";

export function StockGroupsView(props: StockGroupsViewProps) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  const {
    activeInventoryLoading,
    canManageLocation,
    canManageWhatsapp,
    canViewCost,
    emptyMessage,
    filteredStockGroups,
    formatAmount,
    groupExportMenu,
    groupSearchControls,
    renderGroupHeader,
    headerFiltersActive,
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
  } = useStockGroupsViewState(props);
  // Phones: compact title with one Actions menu, a two-column summary and a card per stock group.
  if (isPhone) {
    const renderErpMobileActionsMenu = () => (
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="wrap-break-word text-xl font-bold leading-snug">{selectedLocationLocal.name}</h2>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            {t("location-inventory.stockGroups")}
          </p>
        </div>
        <ErpMobileActionsMenu
          data-testid="button-stock-groups-actions"
          actions={[
            {
              label: t("location-inventory.viewAllStockItems"),
              icon: List,
              onSelect: () => {
                setViewAllItems(true);
                setItemSearchTerm("");
              },
              testId: "button-view-all-items",
            },
            {
              label: showZeroStock ? t("location-inventory.hideZeroStock") : t("location-inventory.showZeroStock2"),
              icon: Eye,
              onSelect: () => setShowZeroStock(!showZeroStock),
              testId: "button-show-zero",
            },
            {
              label: t("location-inventory.exportExcel"),
              icon: FileSpreadsheet,
              onSelect: handleExportInventory,
              separated: true,
              testId: "menu-export-excel",
            },
            canViewCost && {
              label: t("location-inventory.exportPdfWithCost"),
              icon: Printer,
              onSelect: () => handlePrintWithOption(true),
              testId: "menu-export-pdf-cost",
            },
            {
              label: t("location-inventory.exportPdfWithoutCost"),
              icon: Printer,
              onSelect: () => handlePrintWithOption(false),
              testId: "menu-export-pdf-nocost",
            },
            canManageLocation && {
              label: t("location-inventory.editRenameLocation"),
              icon: Pencil,
              onSelect: () => openRenameDialog(selectedLocationLocal),
              separated: true,
              testId: "button-rename-location",
            },
            canManageLocation &&
              canManageWhatsapp && {
                label: t("location-inventory.whatsappStockReports"),
                icon: MessageCircle,
                onSelect: () => openWaGroupDialog(selectedLocationLocal),
                testId: "button-wa-location",
              },
            canManageLocation && {
              label: t("location-inventory.deleteLocation"),
              icon: Trash2,
              destructive: true,
              onSelect: () => setDeleteDialogOpen(true),
              testId: "menu-delete-location",
            },
          ]}
        />
      </div>
    );
    return (
      <div className="space-y-3" data-testid="stock-groups-phone">
        {renderErpMobileActionsMenu()}

        {!activeInventoryLoading && (
          <StockGroupsSummary
            canViewCost={canViewCost}
            formatAmount={formatAmount}
            stockGroups={stockGroups}
            totalItems={totalItems}
            totalQty={totalQty}
            totalValue={totalValue}
          />
        )}
        {showZeroStock && (
          <p className="text-xs text-muted-foreground" data-testid="text-zero-stock-shown">
            {t("location-inventory.includingZeroStockItems")}
          </p>
        )}

        {groupSearchControls}
        {renderGroupHeader && (
          <PhoneFilterRow aria-label={t("location-inventory.stockGroupColumnFilters")}>
            {stockGroupOverviewColumns.fields.map((field) => (
              <span key={field}>{renderGroupHeader(field, "mobile")}</span>
            ))}
          </PhoneFilterRow>
        )}

        {activeInventoryLoading ? (
          <div className="space-y-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-16 rounded-lg border bg-muted animate-pulse" />
            ))}
          </div>
        ) : (
          <ErpMobileRecordList isEmpty={filteredStockGroups.length === 0} empty={emptyMessage}>
            {filteredStockGroups.map((g) => (
              <ErpMobileRecordCard
                key={g.groupId}
                data-testid={`row-group-${g.groupId}`}
                title={g.groupName}
                subtitle={t("location-inventory.itemsPhrase", { count: g.itemCount })}
                value={
                  <>
                    {formatStockGroupQuantity(g.totalQuantity, !!renderGroupHeader)}
                    <span className="ms-1 text-[11px] font-normal text-muted-foreground">BL</span>
                  </>
                }
                fields={
                  canViewCost
                    ? [
                        { label: t("location-inventory.avgRate"), value: formatAmount(g.averageRate), numeric: true },
                        { label: t("location-inventory.value"), value: formatAmount(g.totalValue), numeric: true },
                      ]
                    : []
                }
                onOpen={() => openGroup(g)}
                openLabel={t("location-inventory.openGroup", { name: g.groupName })}
                actions={groupExportMenu(g)}
              />
            ))}
          </ErpMobileRecordList>
        )}

        {!activeInventoryLoading && filteredStockGroups.length > 0 && (
          <GroupsListTotal
            canViewCost={canViewCost}
            filteredStockGroups={filteredStockGroups}
            formatAmount={formatAmount}
            headerFiltersActive={headerFiltersActive}
            renderGroupHeader={renderGroupHeader}
          />
        )}
      </div>
    );
  }

  return (
    <StockGroupsViewContent
      activeInventoryLoading={activeInventoryLoading}
      canManageLocation={canManageLocation}
      canManageWhatsapp={canManageWhatsapp}
      canViewCost={canViewCost}
      emptyMessage={emptyMessage}
      filteredStockGroups={filteredStockGroups}
      formatAmount={formatAmount}
      groupExportMenu={groupExportMenu}
      groupSearchControls={groupSearchControls}
      renderGroupHeader={renderGroupHeader}
      headerFiltersActive={headerFiltersActive}
      handleExportInventory={handleExportInventory}
      handlePrintWithOption={handlePrintWithOption}
      openGroup={openGroup}
      openRenameDialog={openRenameDialog}
      openWaGroupDialog={openWaGroupDialog}
      selectedLocationLocal={selectedLocationLocal}
      setDeleteDialogOpen={setDeleteDialogOpen}
      setItemSearchTerm={setItemSearchTerm}
      setShowZeroStock={setShowZeroStock}
      setViewAllItems={setViewAllItems}
      showZeroStock={showZeroStock}
      stockGroups={stockGroups}
      totalItems={totalItems}
      totalQty={totalQty}
      totalValue={totalValue}
      whatsappTitle={whatsappTitle}
    />
  );
}

function StockGroupsSummary({
  canViewCost,
  formatAmount,
  stockGroups,
  totalItems,
  totalQty,
  totalValue,
}: {
  canViewCost: boolean;
  formatAmount: (n: number) => string;
  stockGroups: ReturnType<typeof useStockGroupsViewState>["stockGroups"];
  totalItems: number;
  totalQty: number;
  totalValue: number;
}) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  return (
    <ErpMobileSummaryGrid
      data-testid="stock-groups-summary"
      items={[
        { label: t("location-inventory.groups"), value: stockGroups.length },
        { label: t("location-inventory.items"), value: totalItems },
        {
          label: t("location-inventory.qtyBl"),
          value: Math.floor(totalQty).toLocaleString(),
          wide: !canViewCost,
        },
        ...(canViewCost ? [{ label: t("location-inventory.value"), value: formatAmount(totalValue) }] : []),
      ]}
    />
  );
}

function GroupsListTotal({
  canViewCost,
  filteredStockGroups,
  formatAmount,
  headerFiltersActive,
  renderGroupHeader,
}: {
  canViewCost: boolean;
  filteredStockGroups: ReturnType<typeof useStockGroupsViewState>["filteredStockGroups"];
  formatAmount: (n: number) => string;
  headerFiltersActive: boolean;
  renderGroupHeader: ReturnType<typeof useStockGroupsViewState>["renderGroupHeader"];
}) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  return (
    <div
      className="flex items-center justify-between rounded-lg border bg-muted/50 px-3 py-2 text-sm font-semibold"
      data-testid="stock-groups-total"
    >
      <span>
        {headerFiltersActive ? t("location-inventory.filteredTotal") : t("location-inventory.total")} ·{" "}
        {filteredStockGroups.reduce((sum, g) => sum + g.itemCount, 0)} {t("location-inventory.items3")}
      </span>
      <span className="font-mono tabular-nums" dir="ltr">
        {formatStockGroupQuantity(
          filteredStockGroups.reduce((sum, g) => sum + g.totalQuantity, 0),
          !!renderGroupHeader
        )}{" "}
        BL
        {canViewCost && ` · ${formatAmount(filteredStockGroups.reduce((sum, g) => sum + g.totalValue, 0))}`}
      </span>
    </div>
  );
}
