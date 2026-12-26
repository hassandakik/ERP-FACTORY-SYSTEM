import { PageHeader } from "@/components/PageHeader";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/page-state";
import { FileText } from "lucide-react";
import {
  FactoryBrokerVisualStatementCardSection,
  FactoryBrokerStatementFilters,
  useFactoryBrokerVisualStatementState,
} from "./useFactoryBrokerVisualStatementState";
import { BrokerStatementExportMenu } from "./BrokerStatementExportMenu";
import { FactoryBrokerContainersCard } from "./FactoryBrokerContainersCard";
import { FactoryBrokerPaymentsCard } from "./FactoryBrokerPaymentsCard";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySuppliersCatalog } from "@/i18n/catalog/factory-suppliers";

// ─── Component ───────────────────────────────────────────────────────────────

export default function FactoryBrokerVisualStatement() {
  const { t } = useModuleTranslation(factorySuppliersCatalog);
  const {
    allCurrencies,
    brokerId,
    brokers,
    containerTotals,
    error,
    refetch,
    suppliersFailed,
    retrySuppliers,
    formatDisplayDate,
    from,
    isLoading,
    paymentTotals,
    setBrokerId,
    setFrom,
    setTo,
    statement,
    to,
  } = useFactoryBrokerVisualStatementState();

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className="p-4 space-y-4 w-full min-w-0 max-w-full">
      {/* Header */}
      <div className="flex items-center gap-3 flex-wrap">
        <FileText className="h-5 w-5 text-muted-foreground shrink-0" />
        <div>
          <BrokerStatementPageHeader
            allCurrencies={allCurrencies}
            containerTotals={containerTotals}
            formatDisplayDate={formatDisplayDate}
            from={from}
            paymentTotals={paymentTotals}
            statement={statement}
            to={to}
          />
        </div>
      </div>

      {/* Selectors */}
      <FactoryBrokerStatementFilters
        brokerId={brokerId}
        brokers={brokers}
        from={from}
        setBrokerId={setBrokerId}
        setFrom={setFrom}
        setTo={setTo}
        to={to}
      />

      {suppliersFailed && (
        <ErrorState onAction={() => void retrySuppliers()} actionLabel={t("factory-suppliers.tryAgain")} />
      )}

      {!brokerId && !suppliersFailed && <ChooseBrokerHint />}

      {brokerId && isLoading && <StatementSkeleton />}

      {brokerId && error && (
        <ErrorState onAction={() => void refetch()} actionLabel={t("factory-suppliers.tryAgain")} />
      )}

      {statement && (
        <div className="space-y-6">
          {/* ── Section 1: Container Table ───────────────────────────────── */}
          <FactoryBrokerContainersCard
            statement={statement}
            from={from}
            to={to}
            allCurrencies={allCurrencies}
            formatDisplayDate={formatDisplayDate}
            containerTotals={containerTotals}
            filterScope={brokerId}
          />

          {/* ── Section 2: Payments ──────────────────────────────────────── */}
          <FactoryBrokerPaymentsCard
            payments={statement.payments ?? []}
            paymentTotals={paymentTotals}
            formatDisplayDate={formatDisplayDate}
            filterScope={`factory-broker-payments:${brokerId}:${from}:${to}`}
          />

          {/* ── Section 3: Balance Summary ───────────────────────────────── */}
          <FactoryBrokerVisualStatementCardSection
            allCurrencies={allCurrencies}
            containerTotals={containerTotals}
            paymentTotals={paymentTotals}
          />
        </div>
      )}
    </div>
  );
}

function BrokerStatementPageHeader({
  allCurrencies,
  containerTotals,
  formatDisplayDate,
  from,
  paymentTotals,
  statement,
  to,
}: {
  allCurrencies: ReturnType<typeof useFactoryBrokerVisualStatementState>["allCurrencies"];
  containerTotals: ReturnType<typeof useFactoryBrokerVisualStatementState>["containerTotals"];
  formatDisplayDate: ReturnType<typeof useFactoryBrokerVisualStatementState>["formatDisplayDate"];
  from: ReturnType<typeof useFactoryBrokerVisualStatementState>["from"];
  paymentTotals: ReturnType<typeof useFactoryBrokerVisualStatementState>["paymentTotals"];
  statement: ReturnType<typeof useFactoryBrokerVisualStatementState>["statement"];
  to: ReturnType<typeof useFactoryBrokerVisualStatementState>["to"];
}) {
  const { t } = useModuleTranslation(factorySuppliersCatalog);
  return (
    <PageHeader title={t("factory-suppliers.brokerStatement")} subtitle={t("factory-suppliers.containerLevelViewOf")}>
      <BrokerStatementExportMenu
        allCurrencies={allCurrencies}
        containerTotals={containerTotals}
        formatDisplayDate={formatDisplayDate}
        from={from}
        paymentTotals={paymentTotals}
        statement={statement}
        to={to}
      />
    </PageHeader>
  );
}

function StatementSkeleton() {
  return (
    <div className="space-y-3">
      {[1, 2, 3, 4].map((i) => (
        <Skeleton key={i} className="h-10 w-full" />
      ))}
    </div>
  );
}

function ChooseBrokerHint() {
  const { t } = useModuleTranslation(factorySuppliersCatalog);
  return <p className="text-sm text-muted-foreground">{t("factory-suppliers.selectABrokerTo")}</p>;
}
