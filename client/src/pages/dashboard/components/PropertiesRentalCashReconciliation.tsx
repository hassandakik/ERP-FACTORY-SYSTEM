import { Button } from "@/components/ui/button";
import { usePropertiesRentalBalanceSummary } from "@/hooks/rental/usePropertiesRentalBalanceSummary";
import { formatDatePattern, formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";
import { RefreshCw } from "lucide-react";

const usdAmount = (cents: number) => formatMoney(cents / 100, { currency: "USD", minimumFractionDigits: 2 });
const amount = (cents: number) => (cents < 0 ? "-" + usdAmount(-cents) : usdAmount(cents));

function ReconciliationRow({
  label,
  cents,
  total,
  ledgerId,
  go,
}: {
  label: string;
  cents: number;
  total: boolean;
  ledgerId?: number;
  go: (path: string) => void;
}) {
  return (
    <div className={cn("flex items-baseline justify-between gap-4 py-2", total && "border-t font-semibold")}>
      {ledgerId !== undefined ? (
        <button
          type="button"
          className="min-w-0 text-start text-sm break-words text-primary underline underline-offset-4 hover:no-underline focus-visible:ring-2 focus-visible:ring-ring"
          aria-label={`Open account statement for ${label}`}
          onClick={() => go(`/accounts?accountId=${ledgerId}&accountType=ledger`)}
        >
          {label}
        </button>
      ) : (
        <span className="text-sm break-words">{label}</span>
      )}
      <span className="shrink-0 text-sm tabular-nums">{amount(cents)}</span>
    </div>
  );
}

function ReconciliationStatus({ differenceCents }: { differenceCents: number }) {
  const balanced = differenceCents === 0;
  return (
    <div
      className={cn(
        "rounded-md border p-4",
        balanced
          ? "border-success-soft-border bg-success-soft text-success-soft-foreground"
          : "border-destructive/30 bg-destructive/10 text-destructive"
      )}
      role="status"
    >
      <p className="text-sm font-medium">{balanced ? "Balanced" : "Difference — investigation required"}</p>
      <p className="text-3xl font-semibold tabular-nums" data-testid="rental-cash-difference">
        {amount(differenceCents)}
      </p>
      {!balanced && (
        <p className="text-xs mt-1">
          {differenceCents > 0 ? "Cash not yet accounted for" : "Accounted cash exceeds rental income and guarantees"}
        </p>
      )}
    </div>
  );
}

export function PropertiesRentalCashReconciliation({
  companyId,
  go,
}: {
  companyId: number;
  go: (path: string) => void;
}) {
  const summary = usePropertiesRentalBalanceSummary(companyId, true);
  const data = summary.cashReconciliation;
  const row = (label: string, cents: number, total = false, ledgerId?: number) => (
    <ReconciliationRow key={label} label={label} cents={cents} total={total} ledgerId={ledgerId} go={go} />
  );
  return (
    <section
      className="rounded-lg border bg-card p-4 sm:p-5 space-y-4"
      data-testid="properties-rental-cash-reconciliation"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold text-lg">Rental Cash Reconciliation</h2>
          <p className="text-xs text-muted-foreground">All-time posted USD ledger balances</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void summary.refetch()} disabled={summary.isFetching}>
          <RefreshCw className={cn("h-4 w-4 me-2", summary.isFetching && "animate-spin")} /> Refresh
        </Button>
      </div>
      {data && summary.rentAndCashBalance !== null && summary.depositBalance !== null ? (
        <>
          <ReconciliationStatus differenceCents={data.differenceCents} />
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-md border p-3">
              <h3 className="text-sm font-semibold mb-1">Cash to account for</h3>
              {row("Rental income", summary.rentAndCashBalance, false, data.incomeId)}
              {row("Guarantees held", summary.depositBalance, false, data.depositId)}
              {row("Total to account for", data.receivedCents, true)}
            </div>
            <div className="rounded-md border p-3">
              <h3 className="text-sm font-semibold mb-1">Cash accounted for</h3>
              {data.accounts.map((account) => (
                <div key={account.id}>{row(account.name, account.balanceCents, false, account.id)}</div>
              ))}
              {row("Money used out of rental cash", data.moneyUsedCents)}
              {row("Other recorded rental cash, net of transfers", data.otherCashCents)}
              {data.historicalGuaranteesCents !== undefined &&
                row("Historical guarantees transferred to Lubumbashi", data.historicalGuaranteesCents)}
              {row("Total accounted for", data.accountedCents, true)}
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            Difference = total to account for − total accounted for. Internal transfers and posted refunds are not
            counted twice. Historical guarantee transfers are verified from their original posted receipts and outbound
            vouchers, not treated as cash in hand. Outstanding rent and tenant prepayments are shown separately in
            Rentals, not added to this posted-ledger reconciliation.
          </p>
        </>
      ) : (
        <p className="rounded-md border p-4 text-sm text-muted-foreground" role="status">
          {summary.isLoading
            ? "Loading rental cash reconciliation…"
            : "Reconciliation unavailable — account balances could not be verified. Refresh to retry."}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => go("/rentals")}>
            Rentals
          </Button>
          <Button size="sm" variant="outline" onClick={() => go("/vouchers")}>
            Vouchers
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          {data && summary.dataUpdatedAt > 0 ? "Updated " + formatDatePattern(summary.dataUpdatedAt, "pp") + " · " : ""}
          Auto-refreshes every 30 seconds while open
        </p>
      </div>
    </section>
  );
}
