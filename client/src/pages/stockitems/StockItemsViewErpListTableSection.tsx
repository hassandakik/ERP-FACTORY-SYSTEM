import type { StockItem } from "./types";
// Extracted from ./StockItemsView.tsx to keep that module under the source-size cap.
import { parseStockItemHeaders, type StockItemHeaderField } from "@shared/stockItemHeaderFilters";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { selectItemCheckboxProps } from "./selectItemCheckboxProps";
import { ErpListTable, ErpRecordAction } from "@/erp-core";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Edit, Package } from "lucide-react";
import { PAGE_SIZE } from "./utils";
import { StockItemsHeaderFilter } from "./StockItemsHeaderFilter";
import type { StockItemsListProps } from "./stockItemsFeatureTypes";
import { PaginationBar } from "@/components/PaginationBar";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockItemsCatalog } from "@/i18n/catalog/stock-items";

function FilterHeaderCell({
  field,
  companyId,
  filters,
  sort,
}: {
  field: StockItemHeaderField;
  companyId: number | undefined;
  filters: StockItemsListProps["filters"];
  sort: "ascending" | "descending" | undefined;
}) {
  return (
    <TableHead className="text-start px-3 font-medium" aria-sort={sort}>
      <StockItemsHeaderFilter key={companyId} field={field} companyId={companyId} filters={filters} surface="table" />
    </TableHead>
  );
}

function AliasesCell({ codes }: { codes: string[] }) {
  if (codes.length === 0) return <span className="text-xs text-muted-foreground">—</span>;
  return (
    <div className="flex flex-wrap gap-1">
      {codes.map((code) => (
        <Badge key={code} variant="outline" className="text-xs font-mono font-normal">
          {code}
        </Badge>
      ))}
    </div>
  );
}

export function StockItemsViewErpListTableSection({
  page,
  filters,
  lookups,
  selection,
  rowActions,
  recordChanges,
  companyId,
}: StockItemsListProps & { companyId: number | undefined }) {
  const { t } = useModuleTranslation(stockItemsCatalog);
  const { displayItems, totalItems, totalPages, aliasMap } = page;
  const { currentPage, setCurrentPage, debouncedSearch } = filters;
  const { openDetails: handleStockItemClick, openEdit: handleEditClick } = rowActions;
  const recordChangeReason = recordChanges.reason ?? undefined;
  const { selectedIds, allPageSelected, selectAll: handleSelectAll, selectItem: handleSelectItem } = selection;
  const { stockGrades, stockCategories } = lookups;
  const { groupName: getStockGroupName, gradeName: getGradeName, categoryName: getCategoryName } = lookups;
  const sort = parseStockItemHeaders(filters.headerFilterQuery || undefined)?.sort;
  const sortState = (field: StockItemHeaderField) =>
    sort?.field === field ? (sort.direction === "asc" ? ("ascending" as const) : ("descending" as const)) : undefined;
  return (
    <>
      <ErpListTable
        pageKey="stock-items"
        companyId={companyId}
        scrollLabel={t("stock-items.stockItems2")}
        wrapperClassName="stock-items-table-shell hidden md:block phone-land:hidden rounded-xl"
        minimumWidth="800px"
      >
        <TableHeader className="sticky top-0 z-30 bg-muted">
          <TableRow className="h-11 bg-muted/40 border-b">
            <TableHead className="w-10 px-3">
              <Checkbox
                checked={allPageSelected}
                onCheckedChange={(checked) => handleSelectAll(checked === true)}
                aria-label={t("stock-items.selectAll")}
                data-testid="checkbox-select-all"
              />
            </TableHead>
            <FilterHeaderCell field="name" companyId={companyId} filters={filters} sort={sortState("name")} />
            <FilterHeaderCell field="group" companyId={companyId} filters={filters} sort={sortState("group")} />
            {stockGrades.length > 0 && (
              <FilterHeaderCell field="grade" companyId={companyId} filters={filters} sort={sortState("grade")} />
            )}
            {stockCategories.length > 0 && (
              <FilterHeaderCell field="category" companyId={companyId} filters={filters} sort={sortState("category")} />
            )}
            <FilterHeaderCell field="aliases" companyId={companyId} filters={filters} sort={sortState("aliases")} />
            <FilterHeaderCell field="status" companyId={companyId} filters={filters} sort={sortState("status")} />
            <TableHead className="w-20 px-3 text-end font-medium">{t("stock-items.actions")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {displayItems.length === 0 ? (
            <TableRow>
              <TableCell
                colSpan={6 + (stockGrades.length > 0 ? 1 : 0) + (stockCategories.length > 0 ? 1 : 0)}
                className="text-center py-12 text-muted-foreground"
              >
                {debouncedSearch || filters.hasActiveFilters
                  ? t("stock-items.noItemsMatchYour2")
                  : t("stock-items.noStockItemsFound")}
              </TableCell>
            </TableRow>
          ) : (
            displayItems.map((item) => (
              <TableRow
                key={item.id}
                className="stock-items-table-row border-t hover:bg-muted/30 transition-colors cursor-pointer"
                onClick={() => handleStockItemClick(item.id, item.name)}
                data-testid={`row-stock-item-${item.id}`}
              >
                <TableCell className="px-3 py-3" onClick={(event) => event.stopPropagation()}>
                  <Checkbox
                    checked={selectedIds.includes(item.id)}
                    onCheckedChange={(checked) => handleSelectItem(item.id, checked as boolean)}
                    {...selectItemCheckboxProps(item, "checkbox")}
                  />
                </TableCell>
                <ItemNameCell item={item} />
                <TableCell className="px-3 py-3 text-sm text-muted-foreground" data-testid={`group-${item.id}`}>
                  {getStockGroupName(item.stockGroupId) ? (
                    <span className="stock-items-group-pill">{getStockGroupName(item.stockGroupId)}</span>
                  ) : (
                    <span className="text-xs">—</span>
                  )}
                </TableCell>
                {stockGrades.length > 0 && (
                  <TableCell className="px-3 py-3" data-testid={`grade-${item.id}`}>
                    {getGradeName(item.gradeId) ? (
                      <Badge variant="outline" className="text-xs font-normal">
                        {getGradeName(item.gradeId)}
                      </Badge>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </TableCell>
                )}
                {stockCategories.length > 0 && (
                  <TableCell className="px-3 py-3" data-testid={`category-${item.id}`}>
                    {getCategoryName(item.categoryId) ? (
                      <Badge variant="secondary" className="stock-items-category-pill text-xs">
                        {getCategoryName(item.categoryId)}
                      </Badge>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </TableCell>
                )}
                <TableCell className="px-3 py-3 max-w-[180px]" data-testid={`aliases-${item.id}`}>
                  <AliasesCell codes={aliasMap.get(item.id) ?? []} />
                </TableCell>
                <TableCell className="px-3 py-3" data-testid={`status-${item.id}`}>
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
                </TableCell>
                <TableCell className="px-3 py-3 text-end" onClick={(event) => event.stopPropagation()}>
                  <ErpRecordAction
                    size="sm"
                    variant="ghost"
                    onClick={(event) => handleEditClick(item.id, event)}
                    permitted={recordChanges.allowed}
                    deniedReason={recordChangeReason}
                    aria-label={recordChanges.reason ?? t("stock-items.editStockItem2")}
                    data-testid={`button-edit-${item.id}`}
                    className="stock-items-edit-button gap-1.5"
                  >
                    <Edit className="h-3.5 w-3.5" />
                    {t("stock-items.edit")}
                  </ErpRecordAction>
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </ErpListTable>
      <div className="hidden md:block phone-land:hidden">
        <PaginationBar
          page={currentPage}
          totalPages={totalPages}
          total={totalItems}
          pageSize={PAGE_SIZE}
          onPageChange={setCurrentPage}
          noun={t("stock-items.items")}
          data-testid="stock-items-pagination-list"
        />
      </div>
    </>
  );
}

function ItemNameCell({ item }: { item: StockItem }) {
  return (
    <TableCell className="px-3 py-3" data-testid={`name-${item.id}`}>
      <div className="stock-items-name-cell">
        <span className="stock-items-row-icon">
          <Package className="h-4 w-4" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <div className="font-semibold leading-tight">{item.name}</div>
          <div className="text-xs text-muted-foreground mt-1">
            {item.code} · {item.uom}
          </div>
        </div>
      </div>
    </TableCell>
  );
}
