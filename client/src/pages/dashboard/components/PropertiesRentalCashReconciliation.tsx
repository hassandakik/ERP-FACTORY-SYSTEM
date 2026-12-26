import { formatMoney, formatTime } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { usePropertiesRentalBalanceSummary } from "@/hooks/rental/usePropertiesRentalBalanceSummary";
import { cn } from "@/lib/utils";
import { RefreshCw } from "lucide-react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { dashboardCatalog, dashboardText } from "@/i18n/catalog/dashboard";

const amount = (cents: number) => formatMoney(cents / 100, { currency: "USD" });

export function PropertiesRentalCashReconciliation({
  companyId,
  go,
}: {
  companyId: number;
  go: (path: string) => void;
}) {
  const { t, tNode } = useModuleTranslation(dashboardCatalog);
  const summary = usePropertiesRentalBalanceSummary(companyId, true);
  const data = summary.cashReconciliation;
  const row = reconciliationRow(go);
  return (
    <section
      className="rounded-lg border bg-card p-4 sm:p-5 space-y-4"
      data-testid="properties-rental-cash-reconciliation"
    >
      <ReconciliationHeader summary={summary} />
      {data && summary.rentAndCashBalance !== null && summary.depositBalance !== null ? (
        <>
          <CashDifference cents={data.differenceCents} />
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-md border p-3">
              <h3 className="text-sm font-semibold mb-1">{t("dashboard.cashAccount")}</h3>
              {row(t("dashboard.rentalIncome"), summary.rentAndCashBalance, false, data.incomeId)}
              {row(t("dashboard.guaranteesHeld"), summary.depositBalance, false, data.depositId)}
              {row(t("dashboard.totalToAccountFor"), data.receivedCents, true)}
            </div>
            <div className="rounded-md border p-3">
              <h3 className="text-sm font-semibold mb-1">{t("dashboard.cashAccounted")}</h3>
              {data.accounts.map((account) => (
                <div key={account.id}>{row(account.name, account.balanceCents, false, account.id)}</div>
              ))}
              {row(t("dashboard.moneyUsedOutOf"), data.moneyUsedCents)}
              {row(t("dashboard.otherRecordedRentalCash"), data.otherCashCents)}
              {data.historicalGuaranteesCents !== undefined &&
                row(t("dashboard.historicalGuaranteesTransferre"), data.historicalGuaranteesCents)}
              {row(t("dashboard.totalAccountedFor"), data.accountedCents, true)}
            </div>
          </div>
          <p className="text-xs text-muted-foreground">{t("dashboard.differenceTotal")}</p>
        </>
      ) : (
        <p className="rounded-md border p-4 text-sm text-muted-foreground" role="status">
          {summary.isLoading ? t("dashboard.loadingRentalCash") : t("dashboard.reconciliation")}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => go("/rentals")}>
            {t("dashboard.rentals")}
          </Button>
          <Button size="sm" variant="outline" onClick={() => go("/vouchers")}>
            {t("dashboard.vouchers")}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          {tNode("dashboard.autoRefreshesEvery30", {
            value:
              data && summary.dataUpdatedAt > 0
                ? dashboardText("dashboard.updatedDataupdatedat", {
                    dataUpdatedAt: formatTime(new Date(summary.dataUpdatedAt)),
                  })
                : "",
          })}
        </p>
      </div>
    </section>
  );
}

function reconciliationRow(go: (path: string) => void) {
  return (label: string, cents: number, total = false, ledgerId?: number) => (
    <div
      key={label}
      className={cn("flex items-baseline justify-between gap-4 py-2", total && "border-t font-semibold")}
    >
      {ledgerId !== undefined ? (
        <button
          type="button"
          className="min-w-0 text-start text-sm break-words text-primary underline underline-offset-4 hover:no-underline focus-visible:ring-2 focus-visible:ring-ring"
          aria-label={dashboardText("dashboard.openAccountStatement", { label })}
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
function CashDifference({ cents }: { cents: number }) {
  const { t } = useModuleTranslation(dashboardCatalog);
  const balanced = cents === 0;
  return (
    <div
      className={cn(
        "rounded-md border p-4",
        balanced
          ? "border-primary/30 bg-primary/10 text-primary"
          : "border-destructive/30 bg-destructive/10 text-destructive"
      )}
      role="status"
    >
      <p className="text-sm font-medium">{balanced ? t("dashboard.balanced") : t("dashboard.difference")}</p>
      <p className="text-3xl font-semibold tabular-nums" data-testid="rental-cash-difference">
        {amount(cents)}
      </p>
      {!balanced && (
        <p className="text-xs mt-1">
          {cents > 0 ? t("dashboard.cashNotYetAccounted") : t("dashboard.accountedCashExceeds")}
        </p>
      )}
    </div>
  );
}

function ReconciliationHeader({ summary }: { summary: ReturnType<typeof usePropertiesRentalBalanceSummary> }) {
  const { t } = useModuleTranslation(dashboardCatalog);
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 className="font-semibold text-lg">{t("dashboard.rentalCash")}</h2>
        <p className="text-xs text-muted-foreground">{t("dashboard.allTimePostedUsd")}</p>
      </div>
      <Button variant="outline" size="sm" onClick={() => void summary.refetch()} disabled={summary.isFetching}>
        <RefreshCw className={cn("h-4 w-4 me-2", summary.isFetching && "animate-spin")} /> {t("dashboard.refresh")}
      </Button>
    </div>
  );
}
