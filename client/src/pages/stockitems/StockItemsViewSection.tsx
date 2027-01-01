// Extracted from ./StockItemsView.tsx to keep that module under the source-size cap.
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Edit } from "lucide-react";
import { StockItemIcon, StockItemStatusBadge } from "./StockItemListParts";
import { PAGE_SIZE } from "./utils";
import { StockGroupTag } from "./StockGroupTag";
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
  const { displayItems, totalItems, totalPages, pager, aliasMap } = page;
  const { debouncedSearch } = filters;
  const { openDetails: handleStockItemClick, openEdit: handleEditClick } = rowActions;
  const recordChangeReason = recordChanges.reason ?? undefined;
  const { selectedIds, selectItem: handleSelectItem } = selection;
  const { groupName: getStockGroupName, gradeName: getGradeName, categoryName: getCategoryName } = lookups;
  return (
    <div className="hidden p-3 md:block phone-land:hidden sm:p-4">
      {displayItems.length === 0 ? (
        <div className="rounded-lg border bg-card py-16 text-center text-muted-foreground">
          {debouncedSearch ? t("stock-items.noItemsMatchYour") : t("stock-items.noStockItemsFound")}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 2xl:grid-cols-4">
          {displayItems.map((item) => (
            <Card
              key={item.id}
              role="article"
              className="flex flex-col justify-between gap-4 p-4"
              data-testid={"grid-stock-item-" + item.id}
            >
              <div className="flex items-start gap-3">
                <StopRowActivation className="pt-1">
                  <Checkbox
                    checked={selectedIds.includes(item.id)}
                    onCheckedChange={(checked) => handleSelectItem(item.id, checked === true)}
                    aria-label={stockItemsText("stock-items.selectName", { name: item.name })}
                  />
                </StopRowActivation>
                <StockItemIcon />
                <StockItemName handleStockItemClick={handleStockItemClick} item={item} />
              </div>
              <div className="flex flex-wrap gap-2">
                {getStockGroupName(item.stockGroupId) && (
                  <StockGroupTag id={item.stockGroupId} name={getStockGroupName(item.stockGroupId)} />
                )}
                {getGradeName(item.gradeId) && <Badge variant="outline">{getGradeName(item.gradeId)}</Badge>}
                {getCategoryName(item.categoryId) && (
                  <Badge variant="secondary" className="max-w-full whitespace-normal">
                    {getCategoryName(item.categoryId)}
                  </Badge>
                )}
                {(aliasMap.get(item.id) ?? []).map((code) => (
                  <Badge key={code} variant="outline" className="font-mono">
                    {code}
                  </Badge>
                ))}
              </div>
              <div className="flex items-center justify-between gap-2 border-t pt-3">
                <StockItemStatusBadge active={item.active} />
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-1.5"
                  onClick={(event) => handleEditClick(item.id, event)}
                  disabled={!recordChanges.allowed}
                  title={recordChangeReason}
                  aria-label={recordChanges.reason ?? t("stock-items.editStockItem2")}
                >
                  <Edit className="h-3.5 w-3.5" />
                  {t("stock-items.edit")}
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}
      <PaginationBar
        {...pager}
        totalPages={totalPages}
        total={totalItems}
        pageSize={PAGE_SIZE}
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
        className="wrap-break-word text-start font-semibold hover:text-primary hover:underline"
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
