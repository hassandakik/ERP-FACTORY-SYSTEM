import { ViewUsd } from "@/components/ViewUsd";
// Extracted from ./BrokerOverviewPanel.tsx
import { Clock } from "lucide-react";
import { formatUsd } from "@/lib/moneyDisplay";
import { SupplierWithBalance } from "./factorySupplierTypes";
import { DirectContainer } from "./AssignContainersDialog";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySuppliersCatalog, FactorySuppliersMessage } from "@/i18n/catalog/factory-suppliers";

export const usdText = (amount: number | string) => formatUsd(amount, 2);

export function BrokerOverviewSummaryCards({
  parentSup,
  children,
  directContainersLoading,
  directContainers,
  brokerOverviewLoading,
  brokerOwnBalances,
  formatNum,
}: {
  parentSup: SupplierWithBalance;
  children: SupplierWithBalance[];
  directContainersLoading: boolean;
  directContainers: DirectContainer[];
  brokerOverviewLoading: boolean;
  brokerOwnBalances: { currencyCode: string; balance: number; isBrokerPool: boolean }[];
  formatNum: (val: string) => string;
}) {
  const { t } = useModuleTranslation(factorySuppliersCatalog);
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
      <TotalContainersSection parentSup={parentSup} />
      <div className="rounded-xl border p-4">
        <div className="text-xs text-muted-foreground">{t("factory-suppliers.linkedSuppliers")}</div>
        <div className="text-2xl font-bold mt-1">{children.length}</div>
      </div>
      {renderBrokerOverview(parentSup)}
      {/* Direct containers KPI (broker-owned, not yet assigned to a child) */}
      {!directContainersLoading && directContainers.length > 0 && (
        <div className="rounded-xl border border-warning-soft-border p-4">
          <div className="text-xs text-muted-foreground">{t("factory-suppliers.directUnassigned")}</div>
          <div className="text-2xl font-bold mt-1 text-warning-soft-foreground">{directContainers.length}</div>
        </div>
      )}
      {/* OTW card — only shown when there are pending containers */}
      {parentSup.pendingContainers > 0 &&
        (() => {
          const byCC = parentSup.otwByCurrency || {};
          const eurCount = byCC["EUR"] || 0;
          const usdCount = byCC["USD"] || 0;
          const otherCount = Object.entries(byCC)
            .filter(([cc]) => cc !== "EUR" && cc !== "USD")
            .reduce((s, [, n]) => s + n, 0);
          const pills = [
            { label: "EUR", count: eurCount },
            { label: "USD", count: usdCount },
            { label: t("factory-suppliers.other"), count: otherCount },
          ].filter((p) => p.count > 0);
          return (
            <div key="otw" className="rounded-xl border p-4" data-testid="card-otw-containers">
              <div className="text-xs text-muted-foreground flex items-center gap-1">
                <Clock className="h-3 w-3" />
                {t("factory-suppliers.otwContainers")}
              </div>
              <div
                className="text-2xl font-bold mt-1 text-warning-soft-foreground tabular-nums"
                data-testid="text-otw-total"
              >
                {parentSup.pendingContainers}
              </div>
              {pills.length > 0 && (
                <div className="flex flex-wrap gap-1 mt-1.5">
                  {pills.map((p) => (
                    <span
                      key={p.label}
                      className="inline-flex items-center gap-0.5 text-[11px] font-medium px-1.5 py-0.5 rounded-sm bg-warning-soft text-warning-soft-foreground"
                      data-testid={`text-otw-${p.label.toLowerCase()}`}
                    >
                      {p.label} {p.count}
                    </span>
                  ))}
                </div>
              )}
            </div>
          );
        })()}
      {brokerOverviewLoading ? (
        <div className="rounded-xl border p-4">
          <div className="text-xs text-muted-foreground">{t("factory-suppliers.poolBalance")}</div>
          <div className="text-2xl font-bold mt-1 text-muted-foreground animate-pulse">—</div>
        </div>
      ) : (
        brokerOwnBalances.map((b) => (
          <div key={b.currencyCode} className="rounded-xl border p-4">
            <div className="text-xs text-muted-foreground">
              {b.isBrokerPool ? t("factory-suppliers.poolBalance") : t("factory-suppliers.netBalance")} (
              {b.currencyCode})
            </div>
            <div
              className={`text-2xl font-bold mt-1 tabular-nums ${
                b.isBrokerPool
                  ? b.balance > 0
                    ? "text-success-soft-foreground"
                    : "text-destructive-soft-foreground"
                  : b.balance > 0
                    ? "text-destructive-soft-foreground"
                    : "text-success-soft-foreground"
              }`}
              data-testid={`text-pool-balance-${b.currencyCode}`}
            >
              {b.currencyCode === "USD"
                ? usdText(Math.abs(b.balance).toFixed(2))
                : `${b.currencyCode} ${formatNum(Math.abs(b.balance).toFixed(2))}`}
            </div>
            {renderCurrencyBalance(b)}
          </div>
        ))
      )}
    </div>
  );
}

function TotalContainersSection({ parentSup }: { parentSup: SupplierWithBalance }) {
  const { t } = useModuleTranslation(factorySuppliersCatalog);
  return (
    <div className="rounded-xl border p-4">
      <div className="text-xs text-muted-foreground">{t("factory-suppliers.totalContainers")}</div>
      <div className="text-2xl font-bold mt-1" data-testid="text-parent-total-containers">
        {parentSup.totalContainers}
      </div>
    </div>
  );
}

function renderBrokerOverview(parentSup: SupplierWithBalance) {
  return (
    <div className="rounded-xl border p-4">
      <div className="text-xs text-muted-foreground">
        <FactorySuppliersMessage k="factory-suppliers.netBrokerPoolsDisplay" />
      </div>
      {parentSup.usdEquivalentBalance === null ? (
        <div className="text-sm text-warning-soft-foreground mt-1" role="alert">
          <FactorySuppliersMessage
            k="factory-suppliers.fxRateMissing"
            params={{
              usdEquivalentMissingRates: parentSup.usdEquivalentMissingRates?.join(", ") || (
                <FactorySuppliersMessage k="factory-suppliers.brokerStatementUnavailable" />
              ),
            }}
          />
        </div>
      ) : (
        <div
          className={`text-2xl font-bold mt-1 tabular-nums ${
            Number(parentSup.usdEquivalentBalance ?? 0) > 0.005
              ? "text-destructive-soft-foreground"
              : Number(parentSup.usdEquivalentBalance ?? 0) < -0.005
                ? "text-success-soft-foreground"
                : "text-muted-foreground"
          }`}
          data-testid="text-broker-usd-equivalent"
        >
          {Number(parentSup.usdEquivalentBalance ?? 0) < 0 ? "-" : ""}
          <ViewUsd value={Math.abs(Number(parentSup.usdEquivalentBalance ?? 0))} />
        </div>
      )}
    </div>
  );
}

function renderCurrencyBalance(b: { currencyCode: string; balance: number; isBrokerPool: boolean }) {
  return (
    <div className="text-xs text-muted-foreground mt-0.5">
      {b.isBrokerPool ? (
        b.balance > 0 ? (
          <FactorySuppliersMessage k="factory-suppliers.received" />
        ) : b.balance < 0 ? (
          <FactorySuppliersMessage k="factory-suppliers.owed" />
        ) : (
          <FactorySuppliersMessage k="factory-suppliers.settled" />
        )
      ) : b.balance > 0 ? (
        <FactorySuppliersMessage k="factory-suppliers.payableToSuppliers" />
      ) : b.balance < 0 ? (
        <FactorySuppliersMessage k="factory-suppliers.overpaid" />
      ) : (
        <FactorySuppliersMessage k="factory-suppliers.settled" />
      )}
    </div>
  );
}
