import { ArrowRight, ReceiptText, Snowflake, DollarSign, Package } from "lucide-react";
import "@/styles/palette/pos.css";
import "@/styles/pos-daybook-modern.css";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { DaybookHeader, DaybookKpiStrip, DaybookPage } from "@/components/daybook/DaybookFrame";
import { DaybookFilterBar } from "@/components/daybook/DaybookFilterBar";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { usePOSDaybookState } from "./usePOSDaybookState";
import { POSDaybookDaybookResultsSection } from "./POSDaybookDaybookResultsSection";
import { POSDaybookDialogSection } from "./POSDaybookDialogSection";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { formatMoneyDisplay } from "@/lib/moneyDisplay";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";

export default function POSDaybook() {
  const { t, tNode } = useModuleTranslation(posCatalog);

  const {
    canEditDaybook,
    canSeeProfitCost,
    christmasSetting,
    clearAllFilters,
    currentUser,
    columnVouchers,
    headerMenus,
    detailsLoading,
    error,
    formatCashAmount,
    hasActiveFilters,
    hiddenRowIds,
    isAdminOrOwner,
    isError,
    isLoading,
    isLoadingUser,
    isPOS,
    kindLabels,
    kpiValue,
    navigate,
    optionalMutation,
    optionalVoucher,
    pagination,
    periodFilter,
    recordChanges,
    refetch,
    salesOnly,
    searchTerm,
    searchedVouchers,
    selectedVoucher,
    setFilter,
    setHiddenRowIds,
    setOptionalVoucher,
    setSelectedVoucher,
    setTransactionKind,
    setTransactionSearch,
    shiftDay,
    showHidden,
    showState,
    subtitle,
    totalSales,
    transactionKind,
    transactionSearch,
    transfersOnly,
    visibleVouchers,
    voucherDetails,
    whatsappMutation,
  } = usePOSDaybookState();
  const { selectedCurrency } = useCurrencyContext();
  const totalNativeZmw =
    selectedCurrency === "ZMW" &&
    salesOnly.length > 0 &&
    salesOnly.every((sale) => sale.currency === "ZMW" && sale.nativeZmwTotal != null)
      ? salesOnly.reduce((sum, sale) => sum + Number(sale.nativeZmwTotal), 0)
      : null;
  const formatRevenue = (amount: number) =>
    totalNativeZmw === null ? formatCashAmount(amount) : formatMoneyDisplay(amount, { currency: "ZMW" });

  return (
    <DaybookPage className="mx-auto w-full max-w-[1560px] pb-8" data-pos-daybook="modern">
      <DaybookHeader
        title={t("pos.pOSDaybook.posDaybook")}
        meta={
          <>
            <span>{subtitle}</span>
            {christmasSetting.data?.available === true && (
              <span className="pos-daybook-seasonal-chip inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium">
                <Snowflake className="h-3.5 w-3.5" aria-hidden="true" />
                {t("pos.pOSDaybook.christmas")} {christmasSetting.data.enabled ? "On" : "Off"}
              </span>
            )}
          </>
        }
      />

      <DaybookKpiStrip
        label={t("pos.pOSDaybook.salesSummary")}
        items={[
          { id: "sales", label: "Sales", value: kpiValue(String(salesOnly.length)), icon: Package, tone: "count" },
          {
            id: "revenue",
            label: "Total Revenue",
            value: kpiValue(formatRevenue(totalNativeZmw ?? totalSales)),
            icon: DollarSign,
            tone: "value",
          },
          {
            id: "average",
            label: "Avg per Sale",
            value: kpiValue(formatRevenue(salesOnly.length ? (totalNativeZmw ?? totalSales) / salesOnly.length : 0)),
            icon: ReceiptText,
            tone: "active",
          },
          {
            id: "transfers",
            label: "Transfers",
            value: kpiValue(String(transfersOnly.length)),
            icon: ArrowRight,
            tone: "optional",
          },
        ]}
      />

      <DaybookFilterBar
        period={periodFilter}
        onPeriodChange={(next) => setFilter("periodFilter", next)}
        periodTestId="pos-daybook-period-filter"
        onPrevDay={() => shiftDay(-1)}
        onNextDay={() => shiftDay(1)}
        search={transactionSearch}
        onSearchChange={setTransactionSearch}
        searchPlaceholder="Search transactions..."
        searchLabel="Search POS transactions"
        searchTestId="pos-daybook-search"
        activeCount={transactionKind !== "all" ? 1 : 0}
        chips={[
          ...(transactionKind !== "all"
            ? [{ id: "type", label: kindLabels[transactionKind], onRemove: () => setTransactionKind("all") }]
            : []),
          ...(searchTerm
            ? [
                {
                  id: "search",
                  label: <>{tNode("pos.pOSDaybook.search", { searchTerm })}</>,
                  onRemove: () => setTransactionSearch(""),
                },
              ]
            : []),
        ]}
        hasActiveFilters={hasActiveFilters || headerMenus.active || !!searchTerm || transactionKind !== "all"}
        onClearFilters={clearAllFilters}
        data-testid="pos-daybook-filters"
      >
        <Select value={transactionKind} onValueChange={(value) => setTransactionKind(value as typeof transactionKind)}>
          <SelectTrigger className="daybook-filter-control w-full" aria-label={t("pos.pOSDaybook.transactionType")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("pos.pOSDaybook.allTypes")}</SelectItem>
            <SelectItem value="sales">{t("pos.pOSDaybook.sales")}</SelectItem>
            <SelectItem value="transfers">{t("pos.pOSDaybook.transfers")}</SelectItem>
          </SelectContent>
        </Select>
      </DaybookFilterBar>

      <POSDaybookDaybookResultsSection
        currentUser={currentUser}
        columnVouchers={columnVouchers}
        headerMenus={headerMenus}
        error={error}
        formatCashAmount={formatCashAmount}
        hiddenRowIds={hiddenRowIds}
        isError={isError}
        isLoading={isLoading}
        isLoadingUser={isLoadingUser}
        isPOS={isPOS}
        navigate={navigate}
        pagination={pagination}
        recordChanges={recordChanges}
        refetch={refetch}
        searchedVouchers={searchedVouchers}
        setFilter={setFilter}
        setHiddenRowIds={setHiddenRowIds}
        setSelectedVoucher={setSelectedVoucher}
        showHidden={showHidden}
        showState={showState}
        visibleVouchers={visibleVouchers}
        whatsappMutation={whatsappMutation}
      />

      <POSDaybookDialogSection
        canEditDaybook={canEditDaybook}
        currentUser={currentUser}
        canSeeProfitCost={canSeeProfitCost}
        detailsLoading={detailsLoading}
        formatCashAmount={formatCashAmount}
        isAdminOrOwner={isAdminOrOwner}
        optionalMutation={optionalMutation}
        recordChanges={recordChanges}
        selectedVoucher={selectedVoucher}
        setOptionalVoucher={setOptionalVoucher}
        setSelectedVoucher={setSelectedVoucher}
        voucherDetails={voucherDetails}
        whatsappMutation={whatsappMutation}
      />

      <ConfirmDialog
        open={Boolean(optionalVoucher)}
        onOpenChange={(open) => !open && setOptionalVoucher(null)}
        title={t("pos.pOSDaybook.makePosOptional", { voucherNumber: String(optionalVoucher?.voucherNumber ?? "") })}
        description={t("pos.pOSDaybook.thisSuspendsTheSaleFromErp")}
        tone="warning"
        confirmText="Make POS Optional"
        loading={optionalMutation.isPending}
        confirmDisabled={!optionalVoucher}
        onConfirm={async () => {
          if (!optionalVoucher) return;
          await optionalMutation.mutateAsync(optionalVoucher);
        }}
      />
    </DaybookPage>
  );
}
