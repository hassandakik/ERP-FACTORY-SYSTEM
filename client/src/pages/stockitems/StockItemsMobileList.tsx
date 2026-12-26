// Extracted from ./StockItemsView.tsx to keep that module under the source-size cap.
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { selectItemCheckboxProps } from "./selectItemCheckboxProps";
import { Edit } from "lucide-react";
import { PAGE_SIZE } from "./utils";
import { PaginationBar } from "@/components/PaginationBar";
import { activationProps } from "@/lib/keyboardActivation";
import { StopRowActivation } from "@/components/StopRowActivation";
import type { StockItemLookups, StockItemsListProps } from "./stockItemsFeatureTypes";
import type { StockItem } from "./types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockItemsCatalog } from "@/i18n/catalog/stock-items";

export function StockItemsMobileList({
  page,
  filters,
  lookups,
  selection,
  rowActions,
  recordChanges,
  formatAmount,
  hideStockRates,
}: StockItemsListProps & { formatAmount: (value: string) => string; hideStockRates: boolean }) {
  const { t } = useModuleTranslation(stockItemsCatalog);
  const { displayItems, totalItems, totalPages, aliasMap } = page;
  const { currentPage, setCurrentPage, debouncedSearch } = filters;
  const { openDetails: handleStockItemClick, openEdit: handleEditClick } = rowActions;
  const recordChangeReason = recordChanges.reason ?? undefined;
  const { selectedIds, allPageSelected, selectAll: handleSelectAll, selectItem: handleSelectItem } = selection;
  const { gradeName: getGradeName, categoryName: getCategoryName } = lookups;
  return (
    <div className="stock-items-mobile-list md:hidden phone-land:block space-y-2">
      <SelectAllItems allPageSelected={allPageSelected} handleSelectAll={handleSelectAll} />
      {displayItems.length === 0 ? (
        <div className="text-center py-8 text-muted-foreground">
          {debouncedSearch ? t("stock-items.noItemsMatchYour") : t("stock-items.noStockItemsFound")}
        </div>
      ) : (
        displayItems.map((item) => (
          <div
            key={item.id}
            className="stock-items-mobile-card border rounded-xl p-3"
            data-testid={`card-stock-item-${item.id}`}
          >
            <div className="flex items-start gap-3">
              <StopRowActivation className="pt-0.5">
                <Checkbox
                  checked={selectedIds.includes(item.id)}
                  onCheckedChange={(checked) => handleSelectItem(item.id, checked as boolean)}
                  {...selectItemCheckboxProps(item, "checkbox-mobile")}
                />
              </StopRowActivation>
              <div
                className="flex-1 min-w-0 cursor-pointer"
                {...activationProps(() => handleStockItemClick(item.id, item.name))}
              >
                <div className="font-medium truncate" data-testid={`name-mobile-${item.id}`}>
                  {item.name}
                </div>
                <div className="text-xs text-muted-foreground mt-0.5">
                  {item.code} · {item.uom}
                </div>
                <StockItemMobileBadges
                  item={item}
                  aliasMap={aliasMap}
                  getGradeName={getGradeName}
                  getCategoryName={getCategoryName}
                />
                {!hideStockRates && (
                  <div className="text-xs text-muted-foreground mt-1">{formatAmount(item.sellingPrice)}</div>
                )}
              </div>
              <Button
                size="sm"
                variant="ghost"
                onClick={(event) => handleEditClick(item.id, event)}
                disabled={!recordChanges.allowed}
                title={recordChangeReason}
                aria-label={recordChanges.reason ?? t("stock-items.editStockItem2")}
                data-testid={`button-edit-mobile-${item.id}`}
                className="gap-1 shrink-0"
              >
                <Edit className="h-3.5 w-3.5" />
                {t("stock-items.edit")}
              </Button>
            </div>
          </div>
        ))
      )}
      <PaginationBar
        page={currentPage}
        totalPages={totalPages}
        total={totalItems}
        pageSize={PAGE_SIZE}
        onPageChange={setCurrentPage}
        noun={t("stock-items.items")}
        data-testid="stock-items-pagination-mobile"
      />
    </div>
  );
}

function SelectAllItems({
  allPageSelected,
  handleSelectAll,
}: {
  allPageSelected: boolean;
  handleSelectAll: (checked: boolean) => void;
}) {
  const { t } = useModuleTranslation(stockItemsCatalog);
  return (
    <div className="flex items-center gap-2 pb-2 border-b">
      <Checkbox
        checked={allPageSelected}
        onCheckedChange={(checked) => handleSelectAll(checked === true)}
        aria-label={t("stock-items.selectAll")}
        data-testid="checkbox-select-all-mobile"
      />
      <span className="text-sm text-muted-foreground">{t("stock-items.selectAll2")}</span>
    </div>
  );
}

function StockItemMobileBadges({
  item,
  aliasMap,
  getGradeName,
  getCategoryName,
}: {
  item: StockItem;
  aliasMap: Map<number, string[]>;
  getGradeName: StockItemLookups["gradeName"];
  getCategoryName: StockItemLookups["categoryName"];
}) {
  const { t } = useModuleTranslation(stockItemsCatalog);
  return (
    <div className="flex flex-wrap gap-1.5 mt-2">
      <Badge
        variant={item.active ? "default" : "secondary"}
        className="text-xs"
        data-testid={`status-mobile-${item.id}`}
      >
        {item.active ? t("stock-items.active") : t("stock-items.inactive2")}
      </Badge>
      {getGradeName(item.gradeId) && (
        <Badge variant="outline" className="text-xs font-normal" data-testid={`grade-mobile-${item.id}`}>
          {getGradeName(item.gradeId)}
        </Badge>
      )}
      {getCategoryName(item.categoryId) && (
        <Badge variant="secondary" className="text-xs" data-testid={`category-mobile-${item.id}`}>
          {getCategoryName(item.categoryId)}
        </Badge>
      )}
      {(aliasMap.get(item.id) ?? []).map((code) => (
        <Badge
          key={code}
          variant="outline"
          className="text-xs font-mono font-normal"
          data-testid={`alias-mobile-${item.id}`}
        >
          {code}
        </Badge>
      ))}
    </div>
  );
}
