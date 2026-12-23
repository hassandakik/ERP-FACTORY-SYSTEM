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

// ─── Component ───────────────────────────────────────────────────────────────

export default function FactoryBrokerVisualStatement() {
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
          <PageHeader
            title="Broker Statement"
            subtitle="Container-level view of goods cost, freight, commission, and payments"
          >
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

      {suppliersFailed && <ErrorState onAction={() => void retrySuppliers()} actionLabel="Try again" />}

      {!brokerId && !suppliersFailed && <ChooseBrokerHint />}

      {brokerId && isLoading && <StatementSkeleton />}

      {brokerId && error && <ErrorState onAction={() => void refetch()} actionLabel="Try again" />}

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
  return <p className="text-sm text-muted-foreground">Select a broker to view the statement.</p>;
}
