import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { Card } from "@/components/ui/card";
import { Package, ChevronRight } from "lucide-react";
import { useCompany } from "@/contexts/CompanyContext";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { ErpPage, formatErpFixedQuantity } from "@/erp-core";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { erpCompanyDataKey } from "@/erp-core/erpData";
import { EmptyState, LoadingRows } from "@/components/ui/display-state";
import { ErrorState } from "@/components/ui/page-state";
import { financialNumberClassName } from "@/components/ui/page-shell";
import { cn } from "@/lib/utils";
import { useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import { openingClosingColumns } from "@/pages/stock-ledger/stockBalanceColumnHeaders";
import { ColumnFilterToolbar, FilteredNote } from "@/pages/stock-ledger/columnFilterParts";

interface StockGroupSummary {
  id: number;
  code: string;
  name: string;
  opening: {
    quantity: number;
    rate: number;
    value: number;
  };
  closing: {
    quantity: number;
    rate: number;
    value: number;
  };
  itemCount: number;
}

interface OpeningStockData {
  stockGroups: StockGroupSummary[];
  grandTotal: {
    opening: { quantity: number; value: number };
    closing: { quantity: number; value: number };
  };
}

function formatQty(value: number): string {
  if (value === 0) return "";
  return `${formatErpFixedQuantity(value)} BL`;
}

export default function OpeningStockSummary() {
  const [, navigate] = useLocation();
  const { selectedCompany } = useCompany();
  const { formatAmount } = useCurrencyContext();

  const { data, isLoading, isError, refetch } = useQuery<OpeningStockData>({
    queryKey: erpCompanyDataKey("/api/reports/opening-stock-summary", selectedCompany?.id),
    enabled: !!selectedCompany?.id,
  });

  const allGroups = data?.stockGroups ?? [];
  const groups = useLoadedTableColumnMenus(
    allGroups,
    openingClosingColumns,
    JSON.stringify([selectedCompany?.id, selectedCompany?.role]),
    "opening-stock-groups"
  );

  const handleGroupClick = (groupId: number, groupName: string) => {
    navigate(`/opening-stock/${groupId}?name=${encodeURIComponent(groupName)}`);
  };

  const openingRate =
    data?.grandTotal?.opening?.quantity && data.grandTotal.opening.quantity > 0
      ? data.grandTotal.opening.value / data.grandTotal.opening.quantity
      : 0;
  const closingRate =
    data?.grandTotal?.closing?.quantity && data.grandTotal.closing.quantity > 0
      ? data.grandTotal.closing.value / data.grandTotal.closing.quantity
      : 0;

  const renderOpeningRows = () => {
    if (isLoading) return <LoadingRows />;
    if (isError && !data) return <ErrorState onAction={() => void refetch()} actionLabel="Try again" className="m-4" />;
    if (groups.active && allGroups.length > 0 && groups.filteredRows.length === 0)
      return <p className="p-6 text-center text-sm text-muted-foreground">No rows match the column filters</p>;
    if (allGroups.length)
      return groups.filteredRows.map((group) => renderOpeningStockSummaryButton(group, handleGroupClick, formatAmount));
    return (
      <EmptyState
        title="No opening stock data"
        description="Opening stock balances will appear here once inventory values are available."
        icon={<Package className="h-5 w-5" />}
      />
    );
  };
  return (
    <ErpPage
      title="Opening Stock Summary"
      subtitle={selectedCompany?.name}
      icon={<Package className="h-5 w-5" />}
      headerActions={
        <RowsExportMenu
          title="Opening Stock Summary"
          rows={data?.stockGroups ?? []}
          columns={[
            { header: "Particulars", value: (group) => group.name },
            { header: "Opening Quantity (BL)", value: (group) => group.opening.quantity || null, type: "number" },
            { header: "Opening Rate", value: (group) => group.opening.rate || null, type: "number" },
            { header: "Opening Value", value: (group) => group.opening.value || null, type: "number" },
            { header: "Closing Quantity (BL)", value: (group) => group.closing.quantity || null, type: "number" },
            { header: "Closing Rate", value: (group) => group.closing.rate || null, type: "number" },
            { header: "Closing Value", value: (group) => group.closing.value || null, type: "number" },
          ]}
          footer={
            data?.grandTotal
              ? [
                  "Grand Total",
                  data.grandTotal.opening.quantity,
                  openingRate || null,
                  data.grandTotal.opening.value || null,
                  data.grandTotal.closing.quantity,
                  closingRate || null,
                  data.grandTotal.closing.value || null,
                ]
              : undefined
          }
          resource="erp.inventory"
        />
      }
    >
      {allGroups.length > 0 && (
        <ColumnFilterToolbar testId="opening-stock-groups-filters" label="Opening stock column filters">
          {openingClosingColumns.fields.map((field) => (
            <span key={field}>{groups.render(field, "desktop")}</span>
          ))}
        </ColumnFilterToolbar>
      )}
      {groups.active && (
        <FilteredNote
          shown={groups.filteredRows.length}
          total={allGroups.length}
          clear={groups.clear}
          testId="opening-stock-groups-filtered"
        />
      )}
      <Card className="overflow-hidden">
        {renderOpeningStockSummaryDiv()}

        <div className="divide-y">{renderOpeningRows()}</div>

        {data?.grandTotal ? (
          <div className="border-t-2 border-primary bg-muted/50">
            <div className="grid grid-cols-2 p-2 font-bold sm:grid-cols-7 phone-land:grid-cols-2 sm:p-3">
              <div className="text-xs sm:text-sm">Grand Total</div>
              <div className={financialNumberClassName}>
                {formatErpFixedQuantity(data.grandTotal.opening.quantity)} BL
              </div>
              <div className={cn(financialNumberClassName, "hidden sm:block phone-land:hidden")}>
                {openingRate === 0 ? "" : formatAmount(openingRate)}
              </div>
              <div className={cn(financialNumberClassName, "hidden sm:block phone-land:hidden")}>
                {data.grandTotal.opening.value === 0 ? "" : formatAmount(data.grandTotal.opening.value)}
              </div>
              <div className={cn(financialNumberClassName, "hidden border-s ps-2 sm:block")}>
                {formatErpFixedQuantity(data.grandTotal.closing.quantity)} BL
              </div>
              <div className={cn(financialNumberClassName, "hidden sm:block phone-land:hidden")}>
                {closingRate === 0 ? "" : formatAmount(closingRate)}
              </div>
              <div className={cn(financialNumberClassName, "hidden sm:block phone-land:hidden")}>
                {data.grandTotal.closing.value === 0 ? "" : formatAmount(data.grandTotal.closing.value)}
              </div>
            </div>
          </div>
        ) : null}
      </Card>
    </ErpPage>
  );
}

function renderOpeningStockSummaryButton(
  group: StockGroupSummary,
  handleGroupClick: (groupId: number, groupName: string) => void,
  formatAmount: ReturnType<typeof useCurrencyContext>["formatAmount"]
) {
  return (
    <button
      type="button"
      key={group.id}
      className="grid w-full grid-cols-2 p-2 text-start hover-elevate focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset sm:grid-cols-7 phone-land:grid-cols-2 sm:p-3"
      onClick={() => handleGroupClick(group.id, group.name)}
      data-testid={`row-stock-group-${group.id}`}
    >
      <span className="flex min-w-0 items-center gap-1 truncate text-xs font-medium sm:text-sm">
        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground rtl:-scale-x-100" />
        <span className="truncate">{group.name}</span>
      </span>
      <span className={cn(financialNumberClassName, "text-sm")}>{formatQty(group.opening.quantity)}</span>
      <span className={cn(financialNumberClassName, "hidden text-sm sm:block")}>
        {group.opening.rate === 0 ? "" : formatAmount(group.opening.rate)}
      </span>
      <span className={cn(financialNumberClassName, "hidden text-sm sm:block")}>
        {group.opening.value === 0 ? "" : formatAmount(group.opening.value)}
      </span>
      <span className={cn(financialNumberClassName, "hidden border-s ps-2 text-sm sm:block")}>
        {formatQty(group.closing.quantity)}
      </span>
      <span className={cn(financialNumberClassName, "hidden text-sm sm:block")}>
        {group.closing.rate === 0 ? "" : formatAmount(group.closing.rate)}
      </span>
      <span className={cn(financialNumberClassName, "hidden text-sm sm:block")}>
        {group.closing.value === 0 ? "" : formatAmount(group.closing.value)}
      </span>
    </button>
  );
}

function renderOpeningStockSummaryDiv() {
  return (
    <div className="bg-primary text-primary-foreground">
      <div className="grid grid-cols-2 p-2 text-xs font-semibold sm:grid-cols-7 phone-land:grid-cols-2 sm:p-3 sm:text-sm">
        <div>Particulars</div>
        <div className="border-s border-primary-foreground/30 text-center sm:col-span-3">Opening Balance</div>
        <div className="hidden border-s border-primary-foreground/30 text-center sm:col-span-3 sm:block">
          Closing Balance
        </div>
      </div>
      <div className="grid grid-cols-2 px-2 pb-2 text-xs sm:grid-cols-7 phone-land:grid-cols-2 sm:px-3">
        <div />
        <div className="border-s border-primary-foreground/30 ps-2 text-end">Quantity</div>
        <div className="hidden text-end sm:block">Rate</div>
        <div className="hidden text-end sm:block">Value</div>
        <div className="hidden border-s border-primary-foreground/30 ps-2 text-end sm:block">Quantity</div>
        <div className="hidden text-end sm:block">Rate</div>
        <div className="hidden text-end sm:block">Value</div>
      </div>
    </div>
  );
}
