import type { ReactNode } from "react";
import { ArrowRight, ReceiptText, Snowflake, DollarSign, Package } from "lucide-react";
import "@/styles/palette/pos.css";
import "@/styles/pos-daybook-modern.css";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { DaybookHeader, DaybookLedger, DaybookPage } from "@/components/daybook/DaybookFrame";
import { DaybookKpiStrip } from "@/components/daybook/DaybookKpiStrip";
import { DaybookFilterBar } from "@/components/daybook/DaybookFilterBar";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { usePOSDaybookState } from "./usePOSDaybookState";
import { POSDaybookDaybookResultsSection } from "./POSDaybookDaybookResultsSection";
import { POSDaybookDialogSection } from "./POSDaybookDialogSection";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { formatPostedSalesTotal } from "@/lib/postedSalesDisplay";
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
    selectedCompany,
    selectedVoucher,
    setFilter,
    setHiddenRowIds,
    setOptionalVoucher,
    setSelectedVoucher,
    setTransactionKind,
    setTransactionSearch,
    showHidden,
    showState,
    subtitle,
    transactionKind,
    transactionSearch,
    transfersOnly,
    visibleVouchers,
    voucherDetails,
    whatsappMutation,
  } = usePOSDaybookState();
  const currency = useCurrencyContext();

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
                {t("pos.pOSDaybook.christmas")} {christmasSetting.data.enabled ? t("pos.on") : t("pos.off")}
              </span>
            )}
          </>
        }
      />

      <POSDaybookKpis
        salesOnly={salesOnly}
        transferCount={transfersOnly.length}
        currency={currency}
        kpiValue={kpiValue}
      />

      <DaybookLedger>
        <DaybookFilterBar
          period={periodFilter}
          onPeriodChange={(next) => setFilter("periodFilter", next)}
          periodTestId="pos-daybook-period-filter"
          scopeKey={`pos-daybook:${selectedCompany?.id}`}
          search={transactionSearch}
          onSearchChange={setTransactionSearch}
          searchPlaceholder={t("pos.searchTransactions")}
          searchLabel={t("pos.searchPosTransactions")}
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
          <TransactionKindSelect value={transactionKind} onChange={setTransactionKind} />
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
      </DaybookLedger>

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
        title={t("pos.pOSDaybook.makePosOptional", { voucherNumber: optionalVoucher?.voucherNumber })}
        description={t("pos.pOSDaybook.thisSuspendsTheSaleFromErp")}
        tone="warning"
        confirmText={t("pos.makePosOptional")}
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

function POSDaybookKpis({
  salesOnly,
  transferCount,
  currency,
  kpiValue,
}: {
  salesOnly: Parameters<typeof formatPostedSalesTotal>[0];
  transferCount: number;
  currency: Parameters<typeof formatPostedSalesTotal>[1];
  kpiValue: (value: string) => ReactNode;
}) {
  const { t } = useModuleTranslation(posCatalog);
  return (
    <DaybookKpiStrip
      label={t("pos.pOSDaybook.salesSummary")}
      items={[
        {
          id: "sales",
          label: t("pos.sales"),
          value: kpiValue(String(salesOnly.length)),
          icon: Package,
          tone: "count",
        },
        {
          id: "revenue",
          label: t("pos.totalRevenue"),
          value: kpiValue(formatPostedSalesTotal(salesOnly, currency)),
          icon: DollarSign,
          tone: "value",
        },
        {
          id: "average",
          label: t("pos.avgPerSale"),
          value: kpiValue(formatPostedSalesTotal(salesOnly, currency, salesOnly.length || 1)),
          icon: ReceiptText,
          tone: "active",
        },
        {
          id: "transfers",
          label: t("pos.transfers"),
          value: kpiValue(String(transferCount)),
          icon: ArrowRight,
          tone: "optional",
        },
      ]}
    />
  );
}

type TransactionKind = ReturnType<typeof usePOSDaybookState>["transactionKind"];

function TransactionKindSelect({
  value,
  onChange,
}: {
  value: TransactionKind;
  onChange: (value: TransactionKind) => void;
}) {
  const { t } = useModuleTranslation(posCatalog);
  return (
    <Select value={value} onValueChange={(next) => onChange(next as typeof value)}>
      <SelectTrigger className="w-full" aria-label={t("pos.pOSDaybook.transactionType")}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="all">{t("pos.pOSDaybook.allTypes")}</SelectItem>
        <SelectItem value="sales">{t("pos.pOSDaybook.sales")}</SelectItem>
        <SelectItem value="transfers">{t("pos.pOSDaybook.transfers")}</SelectItem>
      </SelectContent>
    </Select>
  );
}
