import type { Dispatch, SetStateAction } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/PageHeader";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  ChevronsDownUp,
  ChevronsUpDown,
  LayoutList,
  Receipt,
  SlidersHorizontal,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import type { PLBasis, PLFilter } from "../types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { salesReportCatalog } from "@/i18n/catalog/sales-report";

type ItemColumnId =
  | "qty"
  | "costPrice"
  | "hassanPrice"
  | "pricePerBale"
  | "costProfitBale"
  | "hassanProfitBale"
  | "costProfitTotal"
  | "hassanProfitTotal";

interface SalesReportDetailHeaderProps {
  handleBack: () => void;
  displayDate: string;
  isCreditSaleParam: string | null;
  creditCustomerLabel: string | null;
  grouping: string;
  searchTerm: string;
  plFilter: PLFilter;
  setPlFilter: Dispatch<SetStateAction<PLFilter>>;
  viewMode: "items" | "bySale";
  setViewMode: Dispatch<SetStateAction<"items" | "bySale">>;
  voucherGroups: { voucherId: number }[];
  expandedVouchers: Set<number>;
  setExpandedVouchers: Dispatch<SetStateAction<Set<number>>>;
  itemGroups: { stockItemId: number }[];
  expandedItems: Set<string>;
  setExpandedItems: Dispatch<SetStateAction<Set<string>>>;
  setExpandedLocations: Dispatch<SetStateAction<Set<string>>>;
  hiddenColumns: Set<ItemColumnId>;
  setHiddenColumns: Dispatch<SetStateAction<Set<ItemColumnId>>>;
  ITEM_COLUMNS: readonly { id: ItemColumnId; label: string }[];
  toggleColumn: (id: ItemColumnId) => void;
  plBasis: PLBasis;
  setPlBasis: Dispatch<SetStateAction<PLBasis>>;
}

export function SalesReportDetailHeader(props: SalesReportDetailHeaderProps) {
  const { t, tNode } = useModuleTranslation(salesReportCatalog);
  const {
    handleBack,
    displayDate,
    isCreditSaleParam,
    creditCustomerLabel,
    grouping,
    searchTerm,
    plFilter,
    setPlFilter,
    viewMode,
    setViewMode,
    voucherGroups,
    expandedVouchers,
    setExpandedVouchers,
    itemGroups,
    expandedItems,
    setExpandedItems,
    setExpandedLocations,
    hiddenColumns,
    setHiddenColumns,
    ITEM_COLUMNS,
    toggleColumn,
    plBasis,
    setPlBasis,
  } = props;
  const renderFilterBasisToggle = () =>
    plFilter !== "all" && (
      <div className="flex items-center gap-1 rounded-md border p-1" data-testid="filter-basis-toggle">
        <span className="text-xs text-muted-foreground px-1">{t("sales-report.by")}</span>
        <Button
          variant="ghost"
          size="sm"
          className={plBasis === "config" ? "toggle-elevate toggle-elevated" : "toggle-elevate"}
          onClick={() => setPlBasis("config")}
          data-testid="button-basis-config"
        >
          {t("sales-report.hassanSPL2")}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className={plBasis === "cost" ? "toggle-elevate toggle-elevated" : "toggle-elevate"}
          onClick={() => setPlBasis("cost")}
          data-testid="button-basis-cost"
        >
          {t("sales-report.costPL2")}
        </Button>
      </div>
    );
  const renderColumnPicker = () => (
    <Popover>
      <ColumnsMenuTrigger hiddenColumns={hiddenColumns} />
      <PopoverContent className="w-56 p-2" align="end" aria-labelledby="sales-detail-columns-title">
        <p id="sales-detail-columns-title" className="text-xs font-medium text-muted-foreground px-2 pb-1">
          {t("sales-report.showHideColumns")}
        </p>
        <ColumnToggleList ITEM_COLUMNS={ITEM_COLUMNS} hiddenColumns={hiddenColumns} toggleColumn={toggleColumn} />
        {hiddenColumns.size > 0 && (
          <div className="border-t mt-1 pt-1 px-2">
            <button
              className="text-xs text-muted-foreground hover:text-foreground cursor-pointer"
              onClick={() => setHiddenColumns(new Set())}
              data-testid="button-show-all-columns"
            >
              {t("sales-report.showAll")}
            </button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
  return (
    <div className="space-y-3">
      <PageHeader
        title={t("sales-report.salesDetails", { displayDate })}
        onBack={handleBack}
        backButtonTestId="button-back-to-sales-report"
        meta={
          <>
            {isCreditSaleParam === "true" && (
              <Badge variant="warning">
                {tNode("sales-report.creditSales", { value: creditCustomerLabel ? ` · ${creditCustomerLabel}` : "" })}
              </Badge>
            )}
            <OnThisDaySection grouping={grouping} searchTerm={searchTerm} />
          </>
        }
      />
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex min-w-0 flex-col gap-1 items-end" data-testid="filter-pl-toggle">
          <div className="flex min-w-0 flex-wrap items-center gap-1 rounded-md border p-1">
            <Button
              variant="ghost"
              size="sm"
              className={plFilter === "all" ? "toggle-elevate toggle-elevated" : "toggle-elevate"}
              onClick={() => setPlFilter("all")}
              data-testid="button-filter-all"
            >
              <LayoutList className="h-3.5 w-3.5 me-1" />
              {t("sales-report.all")}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className={plToggleClass(plFilter === "gain", "text-success-soft-foreground")}
              onClick={() => setPlFilter("gain")}
              data-testid="button-filter-gaining"
            >
              <TrendingUp className="h-3.5 w-3.5 me-1" />
              {t("sales-report.gaining")}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className={plToggleClass(plFilter === "loss", "text-destructive-soft-foreground")}
              onClick={() => setPlFilter("loss")}
              data-testid="button-filter-losing"
            >
              <TrendingDown className="h-3.5 w-3.5 me-1" />
              {t("sales-report.losing")}
            </Button>
            <div className="w-px h-5 bg-border mx-0.5" />
            <Button
              variant="ghost"
              size="sm"
              className={viewMode === "bySale" ? "toggle-elevate toggle-elevated" : "toggle-elevate"}
              onClick={() => setViewMode(viewMode === "bySale" ? "items" : "bySale")}
              data-testid="button-view-by-sale"
            >
              <Receipt className="h-3.5 w-3.5 me-1" />
              MHD
            </Button>
          </div>
          <div className="flex items-center gap-1">
            {viewMode === "bySale" && voucherGroups.length > 0 && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  const allExpanded = expandedVouchers.size >= voucherGroups.length;
                  if (allExpanded) {
                    setExpandedVouchers(new Set());
                  } else {
                    setExpandedVouchers(new Set(voucherGroups.map((v) => v.voucherId)));
                  }
                }}
                data-testid="button-expand-collapse-all"
              >
                {expandedVouchers.size >= voucherGroups.length ? (
                  <>
                    <ChevronsDownUp className="h-3.5 w-3.5 me-1" />
                    {t("sales-report.collapseAll")}
                  </>
                ) : (
                  <>
                    <ChevronsUpDown className="h-3.5 w-3.5 me-1" />
                    {t("sales-report.expandAll")}
                  </>
                )}
              </Button>
            )}
            {viewMode === "items" && itemGroups.length > 0 && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  const allExpanded = expandedItems.size >= itemGroups.length;
                  if (allExpanded) {
                    setExpandedItems(new Set());
                    setExpandedLocations(new Set());
                  } else {
                    setExpandedItems(new Set(itemGroups.map((g) => String(g.stockItemId))));
                  }
                }}
                data-testid="button-expand-collapse-all-items"
              >
                {expandedItems.size >= itemGroups.length ? (
                  <>
                    <ChevronsDownUp className="h-3.5 w-3.5 me-1" />
                    {t("sales-report.collapseAll")}
                  </>
                ) : (
                  <>
                    <ChevronsUpDown className="h-3.5 w-3.5 me-1" />
                    {t("sales-report.expandAll")}
                  </>
                )}
              </Button>
            )}
            {viewMode === "bySale" && renderColumnPicker()}
          </div>
          {renderFilterBasisToggle()}
        </div>
      </div>
    </div>
  );
}

function OnThisDaySection({ grouping, searchTerm }: { grouping: string; searchTerm: string }) {
  const { tNode, t } = useModuleTranslation(salesReportCatalog);
  return (
    <span>
      {tNode("sales-report.allItemsSold", {
        value:
          grouping === "daily"
            ? t("sales-report.onThisDay")
            : grouping === "monthly"
              ? t("sales-report.thisMonth")
              : t("sales-report.thisYear"),
      })}
      {searchTerm && (
        <span className="ms-1 text-muted-foreground/70">{tNode("sales-report.filteredBy", { searchTerm })}</span>
      )}
    </span>
  );
}

function ColumnToggleList({
  ITEM_COLUMNS,
  hiddenColumns,
  toggleColumn,
}: Pick<SalesReportDetailHeaderProps, "ITEM_COLUMNS" | "hiddenColumns" | "toggleColumn">) {
  return (
    <div className="space-y-1">
      {ITEM_COLUMNS.map((c) => (
        <label
          key={c.id}
          className="flex items-center gap-2 px-2 py-1.5 rounded-sm hover-elevate cursor-pointer"
          data-testid={`toggle-col-${c.id}`}
        >
          <Checkbox checked={!hiddenColumns.has(c.id)} onCheckedChange={() => toggleColumn(c.id)} className="h-4 w-4" />
          <span className="text-sm">{c.label}</span>
        </label>
      ))}
    </div>
  );
}

function plToggleClass(active: boolean, tone: string) {
  return active ? `toggle-elevate toggle-elevated ${tone}` : "toggle-elevate";
}

function ColumnsMenuTrigger({ hiddenColumns }: { hiddenColumns: SalesReportDetailHeaderProps["hiddenColumns"] }) {
  const { t, tNode } = useModuleTranslation(salesReportCatalog);
  return (
    <PopoverTrigger asChild>
      <Button variant="outline" size="sm" data-testid="button-toggle-columns">
        <SlidersHorizontal className="h-3.5 w-3.5 me-1" />
        {t("sales-report.columns")}
        {hiddenColumns.size > 0 && (
          <span className="ms-1 text-xs text-muted-foreground">
            {tNode("sales-report.hidden", { size: hiddenColumns.size })}
          </span>
        )}
      </Button>
    </PopoverTrigger>
  );
}
