import { useSaveAction } from "@/hooks/use-save-action";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { type SetStateAction, type Dispatch, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Package, RefreshCw, Calendar } from "lucide-react";
import { useCompany } from "@/contexts/CompanyContext";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { format } from "date-fns";
import { ReportPeriodFilter } from "@/components/ui/report-period-filter";
import { type PeriodFilterValue, getDefaultPeriodValue } from "@/components/ui/period-filter";
import { ErpPage } from "@/erp-core";
import { formatFixed } from "@/lib/format/numbers";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { erpCompanyDataKey, erpRequestUrl, invalidateErpDataFamilies } from "@/erp-core/erpData";
import { PageActions, financialNumberClassName } from "@/components/ui/page-shell";
import { cn } from "@/lib/utils";

import { useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import { closingGroupColumns } from "@/pages/stock-ledger/stockBalanceColumnHeaders";
import { ColumnFilterToolbar, FilteredNote } from "@/pages/stock-ledger/columnFilterParts";
import { type StockGroupSummary, ClosingStockGroupRows } from "./ClosingStockGroupRows";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockSummaryCatalog, StockSummaryMessage } from "@/i18n/catalog/stock-summary";

interface ClosingStockData {
  stockGroups: StockGroupSummary[];
  grandTotal: {
    quantity: number;
    rate: number;
    value: number;
  };
}

export default function ClosingStockSummary() {
  const { t } = useModuleTranslation(stockSummaryCatalog);

  const [, navigate] = useLocation();
  const { selectedCompany } = useCompany();
  const { formatAmount } = useCurrencyContext();
  // View Only and Create Only cannot carry stock forward as opening stock.
  const { allowed: canChangeExistingRecords } = useExistingRecordChangeAccess();
  const [periodFilter, setPeriodFilter] = useState<PeriodFilterValue>(getDefaultPeriodValue("today"));

  const closingQueryUrl = erpRequestUrl("/api/reports/closing-stock-summary", {
    fromDate: periodFilter.fromDate,
    toDate: periodFilter.toDate,
  });
  const { data, isLoading, isError, refetch } = useQuery<ClosingStockData>({
    queryKey: erpCompanyDataKey(closingQueryUrl, selectedCompany?.id),
    queryFn: async () => {
      const response = await fetch(closingQueryUrl);
      if (!response.ok) throw new Error(t("stock-summary.failedToFetchClosing"));
      return response.json();
    },
    enabled: selectedCompany?.id != null,
  });

  const { toast } = useToast();
  const [showCarryForwardDialog, setShowCarryForwardDialog] = useState(false);
  const [asOfDate, setAsOfDate] = useState<string>(format(new Date(), "yyyy-MM-dd"));

  const carryForwardMutation = useCarryForwardMutation(toast, setShowCarryForwardDialog);

  const allGroups = data?.stockGroups ?? [];
  const groups = useLoadedTableColumnMenus(
    allGroups,
    closingGroupColumns,
    JSON.stringify([selectedCompany?.id, selectedCompany?.role, periodFilter.fromDate, periodFilter.toDate]),
    "closing-stock-groups"
  );

  const handleGroupClick = (groupId: number, groupName: string) => {
    navigate(`/closing-stock/${groupId}?name=${encodeURIComponent(groupName)}`);
  };

  return (
    <ErpPage
      title={t("stock.closing.closingStockSummary")}
      subtitle={t("stock-summary.currentInventoryValues", {
        value: selectedCompany?.name ? ` — ${selectedCompany.name}` : "",
      })}
      icon={<Package className="h-5 w-5" />}
      headerActions={
        <PageActions>
          <ReportPeriodFilter
            jumpMode="day"
            value={periodFilter}
            onChange={setPeriodFilter}
            data-testid="period-filter-closing-stock"
          />
          <RowsExportMenu
            title={t("stock.closing.closingStockSummary")}
            rows={data?.stockGroups ?? []}
            columns={[
              { header: t("stock-summary.particulars"), value: (group) => group.name },
              {
                header: t("stock-summary.quantityBl"),
                value: (group) => group.closing.quantity || null,
                type: "number",
              },
              {
                header: t("stock-summary.rate"),
                value: (group) => (group.closing.rate > 0 ? group.closing.rate : null),
                type: "number",
              },
              {
                header: t("stock-summary.value"),
                value: (group) => (group.closing.value > 0 ? group.closing.value : null),
                type: "number",
              },
            ]}
            footer={
              data?.grandTotal
                ? ["Grand Total", data.grandTotal.quantity, data.grandTotal.rate, data.grandTotal.value]
                : undefined
            }
            resource="erp.inventory"
            period={{ from: periodFilter.fromDate, to: periodFilter.toDate }}
          />
          {canChangeExistingRecords && data?.grandTotal && data.grandTotal.value > 0 ? (
            <Button onClick={() => setShowCarryForwardDialog(true)} data-testid="button-carryforward-stock">
              <RefreshCw className="me-2 h-4 w-4" />
              {t("stock.closing.setAsOpeningStock")}
            </Button>
          ) : null}
        </PageActions>
      }
    >
      <Dialog open={showCarryForwardDialog} onOpenChange={setShowCarryForwardDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("stock.closing.setOpeningTitle")}</DialogTitle>
            <DialogDescription>{t("stock.closing.dateWarning")}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <CalculateDateSection asOfDate={asOfDate} setAsOfDate={setAsOfDate} />
            <div className="space-y-2 border-t pt-4">
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">{t("stock.closing.company")}</span>
                <span className="font-medium">{selectedCompany?.name}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">{t("stock.closing.currentInventoryValue")}</span>
                <span className="font-mono font-medium tabular-nums">{formatAmount(data?.grandTotal?.value ?? 0)}</span>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowCarryForwardDialog(false)}>
              {t("stock.closing.cancel")}
            </Button>
            <Button
              onClick={() => carryForwardMutation.mutate(asOfDate)}
              disabled={carryForwardMutation.isPending}
              data-testid="button-confirm-carryforward"
            >
              {carryForwardMutation.isPending ? t("stock-summary.processing") : t("stock-summary.setAsOpeningStock")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {allGroups.length > 0 && (
        <ColumnFilterToolbar testId="closing-stock-groups-filters" label={t("stock.closing.filters")}>
          {closingGroupColumns.fields.map((field) => (
            <span key={field}>{groups.render(field, "desktop")}</span>
          ))}
        </ColumnFilterToolbar>
      )}
      {groups.active && (
        <FilteredNote
          shown={groups.filteredRows.length}
          total={allGroups.length}
          clear={groups.clear}
          testId="closing-stock-groups-filtered"
        />
      )}
      <Card className="overflow-hidden">
        {renderClosingStockSummaryDiv()}

        <ClosingStockGroupRows
          isLoading={isLoading}
          isError={isError}
          onRetry={() => void refetch()}
          groups={data ? groups.filteredRows : undefined}
          filteredOut={groups.active && allGroups.length > 0 && groups.filteredRows.length === 0}
          formatAmount={formatAmount}
          onOpenGroup={handleGroupClick}
        />

        {data?.grandTotal ? (
          <div className="border-t-2 border-primary bg-muted/50">
            <div className="grid grid-cols-2 p-2 font-bold sm:grid-cols-4 phone-land:grid-cols-2 sm:p-3">
              <div className="text-xs sm:text-sm">{t("stock.closing.grandTotal")}</div>
              <div className={financialNumberClassName}>{formatFixed(data.grandTotal.quantity)} BL</div>
              <div className={cn(financialNumberClassName, "hidden sm:block phone-land:hidden")}>
                {formatAmount(data.grandTotal.rate)}
              </div>
              <div className={cn(financialNumberClassName, "hidden sm:block phone-land:hidden")}>
                {formatAmount(data.grandTotal.value)}
              </div>
            </div>
          </div>
        ) : null}
      </Card>
    </ErpPage>
  );
}

function CalculateDateSection({
  asOfDate,
  setAsOfDate,
}: {
  asOfDate: string;
  setAsOfDate: Dispatch<SetStateAction<string>>;
}) {
  const { t } = useModuleTranslation(stockSummaryCatalog);
  return (
    <div className="space-y-2">
      <Label htmlFor="as-of-date" className="flex items-center gap-2">
        <Calendar className="h-4 w-4" />
        {t("stock.closing.calculateDate")}
      </Label>
      <Input
        id="as-of-date"
        type="date"
        value={asOfDate}
        onChange={(event) => setAsOfDate(event.target.value)}
        data-testid="input-as-of-date"
      />
      <p className="text-xs text-muted-foreground">{t("stock.closing.calculationNote")}</p>
    </div>
  );
}

function useCarryForwardMutation(
  toast: ReturnType<typeof useToast>["toast"],
  setShowCarryForwardDialog: React.Dispatch<React.SetStateAction<boolean>>
) {
  const { t } = useModuleTranslation(stockSummaryCatalog);

  return useSaveAction({
    mutationFn: async (date: string) => {
      const response = await apiRequest("POST", "/api/reports/carryforward-closing-stock", { asOfDate: date });
      return response.json();
    },
    success: (result) => ({ title: t("stock.closing.saved"), description: result.message }),
    onSaved: () => {
      setShowCarryForwardDialog(false);
      void invalidateErpDataFamilies(queryClient, [
        "/api/reports/closing-stock-summary",
        "/api/reports/opening-stock-summary",
      ]);
    },
    errorTitle: t("stock.closing.failed"),
    errorFallback: t("stock-summary.failedToCarryForward"),
  });
}

function renderClosingStockSummaryDiv() {
  return (
    <div className="bg-primary text-primary-foreground">
      <div className="grid grid-cols-2 p-2 text-xs font-semibold sm:grid-cols-4 phone-land:grid-cols-2 sm:p-3 sm:text-sm">
        <div>
          <StockSummaryMessage k="stock.closing.particulars" />
        </div>
        <div className="hidden border-s border-primary-foreground/30 text-center sm:col-span-3 sm:block">
          <StockSummaryMessage k="stock.closing.closingBalance" />
        </div>
        <div className="border-s border-primary-foreground/30 ps-2 text-end sm:hidden phone-land:block">
          <StockSummaryMessage k="stock.closing.quantity" />
        </div>
      </div>
      <div className="grid grid-cols-2 px-2 pb-2 text-xs sm:grid-cols-4 phone-land:grid-cols-2 sm:px-3">
        <div />
        <div className="hidden border-s border-primary-foreground/30 ps-2 text-end sm:block">
          <StockSummaryMessage k="stock.closing.quantity" />
        </div>
        <div className="hidden text-end sm:block">
          <StockSummaryMessage k="stock.closing.rate" />
        </div>
        <div className="hidden text-end sm:block">
          <StockSummaryMessage k="stock.closing.value" />
        </div>
      </div>
    </div>
  );
}
