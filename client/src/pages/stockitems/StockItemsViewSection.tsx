// Extracted from ./StockItemsView.tsx to keep that module under the source-size cap.
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Edit, Package } from "lucide-react";
import { PAGE_SIZE } from "./utils";
import { PaginationBar } from "@/components/PaginationBar";
import { StopRowActivation } from "@/components/StopRowActivation";
import type { StockItemsListProps } from "./stockItemsFeatureTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockItemsText, stockItemsCatalog } from "@/i18n/catalog/stock-items";
import { type StockItem } from "@/pages/stockitems/types";

export function StockItemsViewSection({
  page,
  filters,
  lookups,
  selection,
  rowActions,
  recordChanges,
}: StockItemsListProps) {
  const { t } = useModuleTranslation(stockItemsCatalog);
  const { displayItems, totalItems, totalPages, aliasMap } = page;
  const { currentPage, setCurrentPage, debouncedSearch } = filters;
  const { openDetails: handleStockItemClick, openEdit: handleEditClick } = rowActions;
  const recordChangeReason = recordChanges.reason ?? undefined;
  const { selectedIds, selectItem: handleSelectItem } = selection;
  const { groupName: getStockGroupName, gradeName: getGradeName, categoryName: getCategoryName } = lookups;
  return (
    <div className="hidden md:block phone-land:hidden">
      {displayItems.length === 0 ? (
        <div className="stock-items-empty-state py-16 text-center text-muted-foreground">
          {debouncedSearch ? t("stock-items.noItemsMatchYour") : t("stock-items.noStockItemsFound")}
        </div>
      ) : (
        <div className="stock-items-grid">
          {displayItems.map((item) => (
            <article key={item.id} className="stock-items-grid-card" data-testid={"grid-stock-item-" + item.id}>
              <div className="flex items-start gap-3">
                <StopRowActivation className="pt-1">
                  <Checkbox
                    checked={selectedIds.includes(item.id)}
                    onCheckedChange={(checked) => handleSelectItem(item.id, checked === true)}
                    aria-label={stockItemsText("stock-items.selectName", { name: item.name })}
                  />
                </StopRowActivation>
                <span className="stock-items-row-icon">
                  <Package className="h-5 w-5" aria-hidden="true" />
                </span>
                <StockItemName handleStockItemClick={handleStockItemClick} item={item} />
              </div>
              <div className="flex flex-wrap gap-2">
                {getStockGroupName(item.stockGroupId) && (
                  <span className="stock-items-group-pill">{getStockGroupName(item.stockGroupId)}</span>
                )}
                {getGradeName(item.gradeId) && <Badge variant="outline">{getGradeName(item.gradeId)}</Badge>}
                {getCategoryName(item.categoryId) && (
                  <Badge variant="secondary" className="stock-items-category-pill">
                    {getCategoryName(item.categoryId)}
                  </Badge>
                )}
                {(aliasMap.get(item.id) ?? []).map((code) => (
                  <Badge key={code} variant="outline" className="font-mono">
                    {code}
                  </Badge>
                ))}
              </div>
              <div className="stock-items-grid-card-footer">
                <Badge
                  variant="outline"
                  className={
                    item.active
                      ? "stock-items-status stock-items-status-active"
                      : "stock-items-status stock-items-status-inactive"
                  }
                >
                  <span className="stock-items-status-dot" aria-hidden="true" />
                  {item.active ? t("stock-items.active") : t("stock-items.inactive2")}
                </Badge>
                <Button
                  size="sm"
                  variant="outline"
                  className="stock-items-edit-button gap-1.5"
                  onClick={(event) => handleEditClick(item.id, event)}
                  disabled={!recordChanges.allowed}
                  title={recordChangeReason}
                  aria-label={recordChanges.reason ?? t("stock-items.editStockItem2")}
                >
                  <Edit className="h-3.5 w-3.5" />
                  {t("stock-items.edit")}
                </Button>
              </div>
            </article>
          ))}
        </div>
      )}
      <PaginationBar
        page={currentPage}
        totalPages={totalPages}
        total={totalItems}
        pageSize={PAGE_SIZE}
        onPageChange={setCurrentPage}
        noun={t("stock-items.items")}
        data-testid="stock-items-pagination-grid"
      />
    </div>
  );
}

function StockItemName({
  handleStockItemClick,
  item,
}: {
  handleStockItemClick: (id: number, name: string) => void;
  item: StockItem;
}) {
  return (
    <div className="min-w-0 flex-1">
      <button
        type="button"
        className="stock-items-grid-name text-start font-semibold hover:underline"
        onClick={() => handleStockItemClick(item.id, item.name)}
      >
        {item.name}
      </button>
      <p className="mt-1 text-xs text-muted-foreground">
        {item.code} · {item.uom}
      </p>
    </div>
  );
}
