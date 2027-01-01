// Extracted from ./StockGroupsView.tsx
import { Badge } from "@/components/ui/badge";
import { formatStockGroupQuantity } from "./stockGroupOverviewHeaders";
import { useStockGroupsViewState } from "./useStockGroupsViewState";
import { StockGroupsViewSection, StockGroupsActionsBar } from "./StockGroupsViewHeader";
import { activationProps } from "@/lib/keyboardActivation";
import { StopRowActivation } from "@/components/StopRowActivation";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { locationInventoryCatalog } from "@/i18n/catalog/location-inventory";

export function StockGroupsViewContent({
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
}: Pick<
  ReturnType<typeof useStockGroupsViewState>,
  | "activeInventoryLoading"
  | "canManageLocation"
  | "canManageWhatsapp"
  | "canViewCost"
  | "emptyMessage"
  | "filteredStockGroups"
  | "formatAmount"
  | "groupExportMenu"
  | "groupSearchControls"
  | "renderGroupHeader"
  | "headerFiltersActive"
  | "handleExportInventory"
  | "handlePrintWithOption"
  | "openGroup"
  | "openRenameDialog"
  | "openWaGroupDialog"
  | "selectedLocationLocal"
  | "setDeleteDialogOpen"
  | "setItemSearchTerm"
  | "setShowZeroStock"
  | "setViewAllItems"
  | "showZeroStock"
  | "stockGroups"
  | "totalItems"
  | "totalQty"
  | "totalValue"
  | "whatsappTitle"
>) {
  const { t, tNode } = useModuleTranslation(locationInventoryCatalog);
  const renderAvgRate = () => <StockGroupsHeadRow canViewCost={canViewCost} renderGroupHeader={renderGroupHeader} />;
  return (
    <section className="space-y-4" data-testid="stock-groups-desktop">
      {/* Location summary — a restrained gradient works in light and dark themes. */}
      <StockGroupsViewSection
        activeInventoryLoading={activeInventoryLoading}
        canManageLocation={canManageLocation}
        canManageWhatsapp={canManageWhatsapp}
        canViewCost={canViewCost}
        formatAmount={formatAmount}
        openRenameDialog={openRenameDialog}
        openWaGroupDialog={openWaGroupDialog}
        selectedLocationLocal={selectedLocationLocal}
        stockGroups={stockGroups}
        totalItems={totalItems}
        totalQty={totalQty}
        totalValue={totalValue}
        whatsappTitle={whatsappTitle}
      />

      {/* Action buttons */}
      <StockGroupsActionsBar
        canManageLocation={canManageLocation}
        canManageWhatsapp={canManageWhatsapp}
        canViewCost={canViewCost}
        handleExportInventory={handleExportInventory}
        handlePrintWithOption={handlePrintWithOption}
        openRenameDialog={openRenameDialog}
        openWaGroupDialog={openWaGroupDialog}
        selectedLocationLocal={selectedLocationLocal}
        setDeleteDialogOpen={setDeleteDialogOpen}
        setItemSearchTerm={setItemSearchTerm}
        setShowZeroStock={setShowZeroStock}
        setViewAllItems={setViewAllItems}
        showZeroStock={showZeroStock}
      />

      {/* Search + categories */}
      <div className="rounded-2xl border border-brand-soft-border bg-brand-soft/80 p-3 shadow-sm dark:bg-card sm:p-4">
        {groupSearchControls}
      </div>
      {/* Stock groups table */}
      {activeInventoryLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-14 animate-pulse rounded-xl border border-brand-soft-border bg-muted/60" />
          ))}
        </div>
      ) : filteredStockGroups.length === 0 && !renderGroupHeader ? (
        <div className="rounded-2xl border border-dashed border-brand-soft-border bg-brand-soft/40 py-16 text-center text-muted-foreground">
          {emptyMessage}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-brand-soft-border bg-card shadow-[0_14px_36px_-24px_rgba(79,70,229,0.55)] dark:bg-card">
          <MobileCardsTable className="w-full min-w-[720px] border-collapse text-sm">
            <thead>{renderAvgRate()}</thead>
            <tbody>
              {filteredStockGroups.length === 0 && (
                <tr>
                  <td className="px-4 py-8 text-center text-muted-foreground" colSpan={canViewCost ? 6 : 4}>
                    {emptyMessage}
                  </td>
                </tr>
              )}
              {filteredStockGroups.map((g) => (
                <tr
                  key={g.groupId}
                  className="group cursor-pointer border-b border-border/70 transition-colors hover:bg-brand-soft/70"
                  {...activationProps(() => openGroup(g), { role: null })}
                  data-testid={`row-group-${g.groupId}`}
                >
                  <td className="px-4 py-3 font-semibold">
                    <div className="flex items-center gap-3">
                      <span
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand text-xs font-bold text-white shadow-sm"
                        aria-hidden="true"
                      >
                        {g.groupName.trim().slice(0, 2).toUpperCase()}
                      </span>
                      <span>{g.groupName}</span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-center">
                    <Badge variant="info" className="rounded-lg border px-3 py-1 font-semibold tabular-nums">
                      {g.itemCount}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-end font-mono">
                    {formatStockGroupQuantity(g.totalQuantity, !!renderGroupHeader)}
                    <span className="ms-1 text-xs text-muted-foreground font-normal">BL</span>
                  </td>
                  {canViewCost && (
                    <>
                      <td className="px-4 py-3 text-end font-mono text-muted-foreground">
                        {formatAmount(g.averageRate)}
                      </td>
                      <td className="px-4 py-3 text-end font-mono font-semibold">{formatAmount(g.totalValue)}</td>
                    </>
                  )}
                  <StopRowActivation className="px-4 py-3 text-end" as="td">
                    {groupExportMenu(g)}
                  </StopRowActivation>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-brand-soft-border bg-brand-soft/70 font-semibold">
                <td className="px-4 py-3 font-bold text-brand-soft-foreground">
                  {headerFiltersActive ? t("location-inventory.filteredTotal") : t("location-inventory.total")}
                </td>
                <td className="px-4 py-3 text-center">
                  <Badge variant="secondary">{filteredStockGroups.reduce((s, g) => s + g.itemCount, 0)}</Badge>
                </td>
                <td className="px-4 py-3 text-end font-mono font-bold">
                  {formatStockGroupQuantity(
                    filteredStockGroups.reduce((s, g) => s + g.totalQuantity, 0),
                    !!renderGroupHeader
                  )}
                  <span className="ms-1 text-xs font-normal text-muted-foreground">BL</span>
                </td>
                {canViewCost && (
                  <>
                    <td className="px-4 py-3" />
                    <td className="px-4 py-3 text-end font-mono font-bold">
                      {formatAmount(filteredStockGroups.reduce((s, g) => s + g.totalValue, 0))}
                    </td>
                  </>
                )}
                <td className="px-4 py-3" />
              </tr>
            </tfoot>
          </MobileCardsTable>
        </div>
      )}

      {filteredStockGroups.length > 0 && (
        <p className="text-xs text-muted-foreground">
          {tNode("location-inventory.showingOfStockGroups", {
            count: stockGroups.length,
            count2: filteredStockGroups.length,
          })}
        </p>
      )}
    </section>
  );
}

function StockGroupsHeadRow({
  canViewCost,
  renderGroupHeader,
}: {
  canViewCost: boolean;
  renderGroupHeader:
    | ((field: "name" | "items" | "quantity", surface: "desktop" | "mobile", iconOnly?: boolean) => React.JSX.Element)
    | undefined;
}) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  return (
    <tr className="border-b border-brand-soft-border bg-brand-soft/80 text-muted-foreground dark:bg-card">
      <th className="text-start px-4 py-3 font-medium">
        {renderGroupHeader?.("name", "desktop") ?? t("location-inventory.name")}
      </th>
      <th className="text-center px-4 py-3 font-medium">
        {renderGroupHeader?.("items", "desktop") ?? t("location-inventory.items")}
      </th>
      <th className="text-end px-4 py-3 font-medium">
        {renderGroupHeader?.("quantity", "desktop") ?? t("location-inventory.totalQtyBl")}
      </th>
      {canViewCost && (
        <>
          <th className="text-end px-4 py-3 font-medium">{t("location-inventory.avgRate")}</th>
          <th className="text-end px-4 py-3 font-medium">{t("location-inventory.totalValue2")}</th>
        </>
      )}
      <th className="text-end px-4 py-3 font-medium">{t("location-inventory.export")}</th>
    </tr>
  );
}
