// Extracted from ./BrokerOverviewPanel.tsx
import { Clock } from "lucide-react";
import { formatUsd } from "@/lib/moneyDisplay";
import { SupplierWithBalance } from "./factorySupplierTypes";
import { DirectContainer } from "./AssignContainersDialog";

export const usdText = (amount: number | string) => formatUsd(amount, 2);

export function BrokerOverviewPanelSection1({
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
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
      <div className="rounded-xl border p-4">
        <div className="text-xs text-muted-foreground">Total Containers</div>
        <div className="text-2xl font-bold mt-1" data-testid="text-parent-total-containers">
          {parentSup.totalContainers}
        </div>
      </div>
      <div className="rounded-xl border p-4">
        <div className="text-xs text-muted-foreground">Linked Suppliers</div>
        <div className="text-2xl font-bold mt-1">{children.length}</div>
      </div>
      <div className="rounded-xl border p-4">
        <div className="text-xs text-muted-foreground">Net broker pools (USD equivalent)</div>
        {parentSup.usdEquivalentBalance === null ? (
          <div className="text-sm text-amber-600 mt-1" role="alert">
            FX rate missing: {parentSup.usdEquivalentMissingRates?.join(", ") || "broker statement unavailable"}
          </div>
        ) : (
          <div
            className={`text-2xl font-bold mt-1 tabular-nums ${
              Number(parentSup.usdEquivalentBalance ?? 0) > 0.005
                ? "text-red-600 dark:text-red-400"
                : Number(parentSup.usdEquivalentBalance ?? 0) < -0.005
                  ? "text-green-600 dark:text-green-400"
                  : "text-muted-foreground"
            }`}
            data-testid="text-broker-usd-equivalent"
          >
            {Number(parentSup.usdEquivalentBalance ?? 0) < 0 ? "-" : ""}
            {usdText(Math.abs(Number(parentSup.usdEquivalentBalance ?? 0)).toFixed(2))}
          </div>
        )}
      </div>
      {/* Direct containers KPI (broker-owned, not yet assigned to a child) */}
      {!directContainersLoading && directContainers.length > 0 && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-800 p-4">
          <div className="text-xs text-muted-foreground">Direct (Unassigned)</div>
          <div className="text-2xl font-bold mt-1 text-amber-600 dark:text-amber-400">{directContainers.length}</div>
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
            { label: "Other", count: otherCount },
          ].filter((p) => p.count > 0);
          return (
            <div key="otw" className="rounded-xl border p-4" data-testid="card-otw-containers">
              <div className="text-xs text-muted-foreground flex items-center gap-1">
                <Clock className="h-3 w-3" />
                OTW Containers
              </div>
              <div
                className="text-2xl font-bold mt-1 text-amber-600 dark:text-amber-400 tabular-nums"
                data-testid="text-otw-total"
              >
                {parentSup.pendingContainers}
              </div>
              {pills.length > 0 && (
                <div className="flex flex-wrap gap-1 mt-1.5">
                  {pills.map((p) => (
                    <span
                      key={p.label}
                      className="inline-flex items-center gap-0.5 text-[11px] font-medium px-1.5 py-0.5 rounded-sm bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300"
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
          <div className="text-xs text-muted-foreground">Pool Balance</div>
          <div className="text-2xl font-bold mt-1 text-muted-foreground animate-pulse">—</div>
        </div>
      ) : (
        brokerOwnBalances.map((b) => (
          <div key={b.currencyCode} className="rounded-xl border p-4">
            <div className="text-xs text-muted-foreground">
              {b.isBrokerPool ? "Pool Balance" : "Net Balance"} ({b.currencyCode})
            </div>
            <div
              className={`text-2xl font-bold mt-1 tabular-nums ${
                b.isBrokerPool
                  ? b.balance > 0
                    ? "text-green-600 dark:text-green-400"
                    : "text-red-600 dark:text-red-400"
                  : b.balance > 0
                    ? "text-red-600 dark:text-red-400"
                    : "text-green-600 dark:text-green-400"
              }`}
              data-testid={`text-pool-balance-${b.currencyCode}`}
            >
              {b.currencyCode === "USD"
                ? usdText(Math.abs(b.balance).toFixed(2))
                : `${b.currencyCode} ${formatNum(Math.abs(b.balance).toFixed(2))}`}
            </div>
            <div className="text-xs text-muted-foreground mt-0.5">
              {b.isBrokerPool
                ? b.balance > 0
                  ? "Received"
                  : b.balance < 0
                    ? "Owed"
                    : "Settled"
                : b.balance > 0
                  ? "Payable to suppliers"
                  : b.balance < 0
                    ? "Overpaid"
                    : "Settled"}
            </div>
          </div>
        ))
      )}
    </div>
  );
}
