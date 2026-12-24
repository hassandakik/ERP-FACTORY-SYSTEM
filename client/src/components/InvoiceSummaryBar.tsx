import { formatNumber } from "@/lib/format";
import { calculateExpectedTotals } from "./invoiceExpectedTotals";
import { cn } from "@/lib/utils";
import { ViewUsd, ViewUsdText } from "@/components/ViewUsd";
import { sum, sumBales, type OrderLike, type Bucket, type LoadingStats } from "./InvoiceSummaryBarHelpers";

export function InvoiceSummaryBar({
  orders,
  hideTotalsUsd = false,
  getRemainingBales,
  getEstimatedKg,
  getEstimatedPrice,
}: {
  orders: OrderLike[];
  hideTotalsUsd?: boolean;
  getRemainingBales?: (order: OrderLike) => number;
  getEstimatedKg?: (order: OrderLike, bales: number) => number;
  getEstimatedPrice?: (order: OrderLike, bales: number) => number;
}) {
  const buckets: Bucket[] = [
    {
      label: "Pending Verification",
      color: "text-warning-soft-foreground",
      dotColor: "bg-yellow-400",
      orders: orders.filter((o) => o.status === "PENDING_VERIFICATION"),
    },
    {
      label: "Verified",
      color: "text-success-soft-foreground",
      dotColor: "bg-green-500",
      orders: orders.filter((o) => o.status === "VERIFIED"),
    },
    {
      label: "Loading",
      color: "text-blue-700 dark:text-blue-400",
      dotColor: "bg-blue-500",
      orders: orders.filter((o) => o.status === "LOADING"),
    },
    {
      label: "Finalized",
      color: "text-foreground",
      dotColor: "bg-primary",
      orders: orders.filter((o) => o.status === "FINALIZED"),
    },
    {
      label: "Draft",
      color: "text-muted-foreground",
      dotColor: "bg-muted-foreground",
      orders: orders.filter((o) => o.status === "DRAFT"),
    },
  ].filter((b) => b.orders.length > 0);

  if (buckets.length === 0) return null;

  const totalBales = sumBales(orders);
  const totalWeight = sum(orders, "totalWeightKg");
  const totalAmount = sum(orders, "grandTotal");
  // Compute loading analysis stats when helpers are provided
  let loadingStats: LoadingStats | null = null;
  if (getRemainingBales && getEstimatedKg && getEstimatedPrice) {
    const stats: LoadingStats = {
      remainingBales: 0,
      remainingKg: 0,
      remainingPrice: 0,
      overloadedBales: 0,
      overloadedKg: 0,
      overloadedPrice: 0,
      underLoadedBales: 0,
      underLoadedKg: 0,
      underLoadedPrice: 0,
      notRequestedBales: 0,
      notRequestedKg: 0,
      notRequestedPrice: 0,
    };

    for (const order of orders) {
      calculateExpectedTotals(order, stats, getEstimatedKg, getEstimatedPrice);
    }

    // Only show if at least one stat is non-zero
    const matchesStatsRemainingBalesOverloaded = () =>
      stats.remainingBales > 0 ||
      stats.overloadedBales > 0 ||
      stats.underLoadedBales > 0 ||
      stats.notRequestedBales > 0;
    if (matchesStatsRemainingBalesOverloaded()) {
      loadingStats = stats;
    }
  }

  const renderUnderloadedOrders = (stats: NonNullable<typeof loadingStats>) =>
    stats.underLoadedBales > 0 && (
      <div className="flex items-start gap-2" data-testid="summary-under-loaded">
        <span className="mt-0.5 h-2.5 w-2.5 rounded-full shrink-0 bg-orange-400" />
        <div className="text-xs">
          <div className="font-semibold leading-tight text-warning-soft-foreground">Under Loaded</div>
          <div className="text-muted-foreground mt-0.5 flex flex-wrap gap-x-3">
            <span>
              <span className="font-medium text-foreground">{stats.underLoadedBales.toLocaleString()}</span> bales
            </span>
            <span>
              <span className="font-medium text-foreground">{formatNumber(stats.underLoadedKg)}</span> kg
            </span>
            {!hideTotalsUsd && (
              <span>
                <span className="font-medium text-foreground">
                  <ViewUsd value={stats.underLoadedPrice} precision={[0, 2]} />
                </span>
              </span>
            )}
          </div>
        </div>
      </div>
    );
  const renderOrderTotal = () =>
    !hideTotalsUsd && (
      <span>
        <ViewUsdText className="font-medium text-foreground" value={totalAmount} precision={[0, 2]} />
      </span>
    );
  return (
    <div className="rounded-md border bg-muted/40 p-3 mb-4 space-y-2" data-testid="invoice-summary-bar">
      {/* Overall total */}
      <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-muted-foreground border-b pb-2">
        <span className="font-semibold text-foreground text-sm">{orders.length} orders total</span>
        <span>
          <span className="font-medium text-foreground">{totalBales.toLocaleString()}</span> bales
        </span>
        <span>
          <span className="font-medium text-foreground">{formatNumber(totalWeight)}</span> kg
        </span>
        {renderOrderTotal()}
      </div>

      {/* Per-status breakdown */}
      <div className="flex flex-wrap gap-x-6 gap-y-2">
        {buckets.map((b) => {
          const bales = sumBales(b.orders);
          const weight = sum(b.orders, "totalWeightKg");
          const amount = sum(b.orders, "grandTotal");
          return (
            <div
              key={b.label}
              className="flex items-start gap-2 min-w-[180px]"
              data-testid={`summary-bucket-${b.label.replace(/\s/g, "-").toLowerCase()}`}
            >
              <span className={cn("mt-0.5 h-2.5 w-2.5 rounded-full shrink-0", b.dotColor)} />
              <div className="text-xs">
                <div className={cn("font-semibold leading-tight", b.color)}>
                  {b.label} <span className="font-normal text-muted-foreground">({b.orders.length})</span>
                </div>
                <div className="text-muted-foreground mt-0.5 flex flex-wrap gap-x-3">
                  <span>
                    <span className="font-medium text-foreground">{bales.toLocaleString()}</span> bales
                  </span>
                  <span>
                    <span className="font-medium text-foreground">{formatNumber(weight)}</span> kg
                  </span>
                  {!hideTotalsUsd && (
                    <span>
                      <ViewUsdText className="font-medium text-foreground" value={amount} precision={[0, 2]} />
                    </span>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Loading analysis — shown when proforma data is available */}
      {loadingStats && (
        <div className="border-t pt-2 mt-1">
          <p className="text-xs font-semibold text-muted-foreground mb-2">Loading Analysis</p>
          <div className="flex flex-wrap gap-x-6 gap-y-2">
            {loadingStats.remainingBales > 0 && (
              <div className="flex items-start gap-2" data-testid="summary-remaining-to-load">
                <span className="mt-0.5 h-2.5 w-2.5 rounded-full shrink-0 bg-destructive" />
                <div className="text-xs">
                  <div className="font-semibold leading-tight text-destructive-soft-foreground">
                    Remaining to be Loaded
                  </div>
                  <div className="text-muted-foreground mt-0.5 flex flex-wrap gap-x-3">
                    <span>
                      <span className="font-medium text-foreground">
                        {loadingStats.remainingBales.toLocaleString()}
                      </span>{" "}
                      bales
                    </span>
                    <span>
                      <span className="font-medium text-foreground">{formatNumber(loadingStats.remainingKg)}</span> kg
                    </span>
                    {!hideTotalsUsd && (
                      <span className="text-muted-foreground/70">
                        est.{" "}
                        <span className="font-medium text-foreground">
                          <ViewUsd value={loadingStats.remainingPrice} precision={[0, 2]} />
                        </span>
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )}

            {loadingStats.overloadedBales > 0 && (
              <div className="flex items-start gap-2" data-testid="summary-overloaded">
                <span className="mt-0.5 h-2.5 w-2.5 rounded-full shrink-0 bg-amber-500" />
                <div className="text-xs">
                  <div className="font-semibold leading-tight text-warning-soft-foreground">Overloaded</div>
                  <div className="text-muted-foreground mt-0.5 flex flex-wrap gap-x-3">
                    <span>
                      <span className="font-medium text-foreground">
                        +{loadingStats.overloadedBales.toLocaleString()}
                      </span>{" "}
                      bales
                    </span>
                    <span>
                      <span className="font-medium text-foreground">{formatNumber(loadingStats.overloadedKg)}</span> kg
                    </span>
                    {!hideTotalsUsd && (
                      <span className="text-muted-foreground/70">
                        est.{" "}
                        <span className="font-medium text-foreground">
                          <ViewUsd value={loadingStats.overloadedPrice} precision={[0, 2]} />
                        </span>
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )}
            {renderUnderloadedOrders(loadingStats)}

            {loadingStats.notRequestedBales > 0 && (
              <div className="flex items-start gap-2" data-testid="summary-not-requested">
                <span className="mt-0.5 h-2.5 w-2.5 rounded-full shrink-0 bg-purple-500" />
                <div className="text-xs">
                  <div className="font-semibold leading-tight text-purple-700 dark:text-purple-400">
                    Loaded Not Requested
                  </div>
                  <div className="text-muted-foreground mt-0.5 flex flex-wrap gap-x-3">
                    <span>
                      <span className="font-medium text-foreground">
                        {loadingStats.notRequestedBales.toLocaleString()}
                      </span>{" "}
                      bales
                    </span>
                    <span>
                      <span className="font-medium text-foreground">{formatNumber(loadingStats.notRequestedKg)}</span>{" "}
                      kg
                    </span>
                    {!hideTotalsUsd && (
                      <span className="text-muted-foreground/70">
                        est.{" "}
                        <span className="font-medium text-foreground">
                          <ViewUsd value={loadingStats.notRequestedPrice} precision={[0, 2]} />
                        </span>
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
