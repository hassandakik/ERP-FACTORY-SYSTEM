import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { PageHeader } from "@/components/PageHeader";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  Package,
  Layers,
  Scale,
  TrendingUp,
  TrendingDown,
  RefreshCw,
  HardHat,
  BarChart3,
  AlertCircle,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { kg, usd } from "./utils";
import { KpiCard } from "./components/KpiCard";
import { SectionHeader } from "./components/SectionHeader";
import { SearchField } from "@/components/ui/search-field";
import { useFactoryFinancialSnapshotPageModel } from "./FactoryFinancialSnapshotPageModel";
import { FactoryFinancialSnapshotAccounts } from "./FactoryFinancialSnapshotAccounts";
import { FactoryFinancialSnapshotSupplierCard } from "./FactoryFinancialSnapshotSupplierCard";
import { ErrorState } from "@/components/ui/page-state";
import { pinKey } from "./financialSnapshotTotals";
import { PinnedAccountsCard } from "./PinnedAccountsCard";
export default function FactoryFinancialSnapshot() {
  const m = useFactoryFinancialSnapshotPageModel();
  // Local aliases keep TypeScript's narrowing of computed through allLoading.
  const { computed } = m;
  const allLoading = m.isLoading || !computed;

  const renderCardContent = (activeComputed: NonNullable<typeof computed>) => (
    <CardContent className="p-4">
      <button
        className="w-full text-start"
        onClick={() => m.setCustomerExpanded((v) => !v)}
        data-testid="button-expand-customer"
      >
        <div className="flex items-start gap-3">
          <div className="mt-0.5 p-2 rounded-md bg-muted shrink-0 text-success-soft-foreground">
            <TrendingUp className="h-4 w-4" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-xs text-muted-foreground font-medium">Customer Credit</p>
            <p
              className="text-lg font-semibold font-mono mt-0.5 text-success-soft-foreground"
              data-testid="value-customer"
            >
              {usd(activeComputed.customerNet)}
            </p>
            <p className="text-xs text-muted-foreground mt-0.5">
              {activeComputed.customerCount === 0
                ? "No customer balances"
                : `${activeComputed.customerCount} customer${activeComputed.customerCount !== 1 ? "s" : ""} · Total owed by customers`}
            </p>
          </div>
          <div className="mt-1 text-muted-foreground shrink-0">
            {m.customerExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </div>
        </div>
      </button>
      {m.customerExpanded && activeComputed.customerList.length > 0 && (
        <div className="mt-3 pt-3 border-t space-y-1">
          {activeComputed.customerList.map((c, i) => (
            <div key={i} className="flex items-center justify-between gap-2 py-1.5 px-2 rounded-md">
              <span className="text-sm text-foreground truncate">{c.name}</span>
              <span className="text-sm font-mono font-medium text-success-soft-foreground shrink-0">
                {usd(c.value)}
              </span>
            </div>
          ))}
        </div>
      )}
      {m.customerExpanded && activeComputed.customerList.length === 0 && (
        <p className="mt-3 pt-3 border-t text-xs text-muted-foreground text-center">No customer balances found</p>
      )}
    </CardContent>
  );
  return (
    <>
      <div className="flex flex-col h-full">
        <div className="sticky top-0 z-50 bg-background border-b">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
            <div className="flex items-center gap-2">
              <BarChart3 className="h-5 w-5 text-muted-foreground" />
              <PageHeader title="Financial Snapshot" />
            </div>
            <div className="flex items-center gap-2">
              {m.lastUpdated && (
                <span className="text-xs text-muted-foreground hidden sm:block">Updated {m.lastUpdated}</span>
              )}
              <Button
                size="sm"
                variant="outline"
                onClick={m.handleRefresh}
                disabled={m.isLoading}
                data-testid="button-refresh-snapshot"
              >
                <RefreshCw className={`h-3.5 w-3.5 me-1.5 ${m.isFetching ? "animate-spin" : ""}`} />
                Refresh
              </Button>
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-6">
          {m.isError && (
            <ErrorState
              title="Part of the snapshot could not be loaded"
              description="The figures below may be missing or out of date."
              actionLabel="Try again"
              onAction={m.handleRefresh}
            />
          )}
          {/* ── Section 1: Factory Floor ─────────────────────────────────── */}
          <div>
            <SectionHeader title="Factory Floor" color="#10b981" />
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <KpiCard
                icon={Package}
                title="Raw Material Value"
                value={computed ? usd(computed.rawMaterialValue) : "—"}
                sub="Remaining stock"
                color="green"
                loading={allLoading}
              />
              <KpiCard
                icon={Layers}
                title="Mix Batches on Tables"
                value={computed ? usd(computed.mixBatchValue) : "—"}
                sub="Active & open batches"
                color="blue"
                loading={allLoading}
              />
              <KpiCard
                icon={Scale}
                title="Bale Stock Weight"
                value={m.snapshot ? kg(m.snapshot.baleWeightTotal) : "—"}
                sub={m.snapshot ? `${m.snapshot.baleCount.toLocaleString()} bales in stock` : undefined}
                color="purple"
                loading={m.loadingSnapshot}
              />
            </div>
          </div>

          <Separator />

          {/* ── Section 2: Balances & Credit ─────────────────────────────── */}
          <div>
            <SectionHeader title="Balances & Credit" color="#f59e0b" />
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {/* ── Supplier Balances (auto: all suppliers) ── */}
              {allLoading ? (
                <KpiCard icon={TrendingDown} title="Supplier Balances" value="—" color="red" loading />
              ) : (
                <FactoryFinancialSnapshotSupplierCard m={m} computed={computed} />
              )}
              {/* ── Customer Credit (auto: all Dr customers) ── */}
              {allLoading ? (
                <KpiCard icon={TrendingUp} title="Customer Credit" value="—" color="green" loading />
              ) : (
                <Card data-testid="kpi-card-customer">{renderCardContent(computed)}</Card>
              )}

              {/* ── Worker Advances Outstanding (pinned) ── */}
              {allLoading ? (
                <KpiCard icon={HardHat} title="Worker Advances Outstanding" value="—" color="amber" loading />
              ) : (
                <PinnedAccountsCard
                  m={m}
                  cardKey="advance"
                  group={computed.advances}
                  icon={HardHat}
                  title="Worker Advances Outstanding"
                  empty="Click + to add advance accounts"
                  hint="Outstanding advances"
                  tone={() => "text-warning-soft-foreground"}
                  expanded={m.advanceExpanded}
                  onToggle={() => m.setAdvanceExpanded((v) => !v)}
                />
              )}
            </div>
          </div>

          <Separator />

          {/* ── Section 3: Accounts & Finance ────────────────────────────── */}
          <FactoryFinancialSnapshotAccounts m={m} />

          {/* ── Disclaimer ───────────────────────────────────────────────── */}
          <div className="flex items-start gap-2 rounded-md border border-muted bg-muted/30 p-3 text-xs text-muted-foreground">
            <AlertCircle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
            <span>
              Values are sourced from the Net Position. Raw material value uses the Factory Raw Material Stock figure.
              Mix batches on table uses the Balance on Table figure. Supplier balances is the sum of all suppliers in
              USD including brokers. Customer credit is the sum of all customer balances. Cash &amp; Bank and Freight /
              Embassy / Shipping accounts are manually configured using the + button.
            </span>
          </div>
        </div>
      </div>

      {/* ── Account Picker Dialog ─────────────────────────────────────── */}
      <Dialog
        open={m.pickerFor !== null}
        onOpenChange={(open) => {
          if (!open) m.setPickerFor(null);
        }}
      >
        <DialogContent className="max-w-md max-h-[80vh] flex flex-col gap-0 p-0">
          <DialogHeader className="p-4 pb-3 border-b shrink-0">
            <DialogTitle>Add {m.cardLabel} Account</DialogTitle>
          </DialogHeader>
          <div className="p-3 border-b shrink-0">
            <SearchField
              className="h-8 text-sm"
              placeholder="Search accounts..."
              value={m.pickerSearch}
              onValueChange={m.setPickerSearch}
              autoFocus
              data-testid="input-picker-search"
            />
          </div>
          <div className="overflow-y-auto flex-1 p-2">
            {m.pickerAccounts.length === 0 && (
              <p className="text-xs text-muted-foreground text-center py-6">
                {m.pickerSearch ? "No accounts match your search" : "All accounts already selected"}
              </p>
            )}
            {m.pickerAccounts.map((acct, i) => {
              const accountId = pinKey(acct);
              const side = acct.side;
              const signedBal = side === "forUs" ? acct.value : -acct.value;
              return (
                <button
                  key={`${accountId}-${i}`}
                  className="w-full flex items-center justify-between gap-3 py-2 px-3 rounded-md hover-elevate text-start"
                  onClick={() => {
                    if (!m.pickerFor) return;
                    m.addAccountMutation.mutate({
                      type: m.pickerFor,
                      body: { accountId, accountType: "ledger", accountName: acct.name },
                    });
                    m.setPickerFor(null);
                  }}
                  disabled={m.addAccountMutation.isPending}
                  data-testid={`button-picker-account-${accountId}`}
                >
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-foreground truncate">{acct.name}</p>
                    {acct.code && (
                      <p className="text-xs text-muted-foreground">
                        {acct.code} · {acct.category}
                      </p>
                    )}
                  </div>
                  <span
                    className={`text-sm font-mono shrink-0 ${signedBal >= 0 ? "text-success-soft-foreground" : "text-destructive-soft-foreground"}`}
                  >
                    {usd(signedBal)}
                  </span>
                </button>
              );
            })}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
