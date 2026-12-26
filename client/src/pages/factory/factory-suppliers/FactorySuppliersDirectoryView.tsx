// Extracted from ./FactorySuppliersDirectory.tsx to keep that module under the source-size cap.
import { useState } from "react";
import { Boxes, Package, Plus, Search, UsersRound, Wallet } from "lucide-react";
import { PageState } from "@/components/ui/page-state";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { FactorySuppliersDialogBundle } from "./FactorySuppliersDialogBundle";
import type { SupplierFilter } from "./useFactorySuppliersModel";
import { Metric, type SuppliersModel } from "./FactorySuppliersDirectoryMetric";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { SuppliersDirectoryExport } from "./SuppliersDirectoryExport";
import { FactorySuppliersDirectoryIdentity } from "./FactorySuppliersDirectoryIdentity";
import { FactorySuppliersDirectoryActions } from "./FactorySuppliersDirectoryActions";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySuppliersCatalog } from "@/i18n/catalog/factory-suppliers";

export function FactorySuppliersDirectory({ model }: { model: SuppliersModel }) {
  const { t, tNode } = useModuleTranslation(factorySuppliersCatalog);
  const formatUsd = useDisplayUsdFormatter();
  // Search only narrows displayed rows; balances remain based on all suppliers.
  const [supplierSearch, setSupplierSearch] = useState("");
  const searchQuery = supplierSearch.trim().toLocaleLowerCase();
  const visibleSuppliers = model.filteredTopLevel.filter((supplier) =>
    supplier.name.toLocaleLowerCase().includes(searchQuery)
  );
  return (
    <div
      data-testid="factory-suppliers-directory"
      className="relative isolate space-y-5 rounded-3xl border border-slate-200/80 bg-slate-50 p-4 shadow-sm sm:p-6 dark:border-[hsl(var(--factory-hue)_50%_22%)] dark:bg-[hsl(var(--factory-hue)_73%_10%)] dark:shadow-[0_18px_48px_rgba(0,0,0,0.22)]"
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        {/* Parties hub "Suppliers" tab: the hub PageHeader titles the page, so no second page title here. */}
        <p className="text-sm text-muted-foreground">
          {tNode("factory-suppliers.brokersStandalone", {
            brokerCount: model.brokerCount,
            standaloneCount: model.standaloneCount,
          })}
        </p>
        <div className="flex w-full flex-col gap-2 sm:flex-row lg:w-auto">
          <div className="relative min-w-0 flex-1 lg:w-72">
            <Search
              className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              value={supplierSearch}
              onChange={(event) => setSupplierSearch(event.target.value)}
              placeholder={t("factory-suppliers.searchSuppliers")}
              aria-label={t("factory-suppliers.searchSuppliers2")}
              data-testid="input-search-suppliers"
              className="h-10 w-full rounded-xl border-border bg-white ps-10 text-foreground placeholder:text-muted-foreground dark:border-[hsl(var(--factory-hue)_35%_33%)] dark:bg-[hsl(var(--factory-hue)_63%_14%)] dark:text-white"
            />
          </div>
          {model.canCreateSupplier && <NewSupplierButton model={model} />}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric
          label={t("factory-suppliers.brokers")}
          value={model.brokerCount}
          icon={<UsersRound className="h-5 w-5" />}
          tone="blue"
        />
        <Metric
          label={t("factory-suppliers.standaloneSuppliers")}
          value={model.standaloneCount}
          icon={<Boxes className="h-5 w-5" />}
          tone="emerald"
        />
        <Metric
          label={t("factory-suppliers.totalContainers")}
          value={model.totalContainers}
          icon={<Package className="h-5 w-5" />}
          tone="violet"
        />
        <div className="rounded-2xl border border-warning-soft-border bg-amber-50 p-4 shadow-sm dark:bg-card ">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-warning-soft text-warning-soft-foreground">
              <Wallet className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-muted-foreground">
                {t("factory-suppliers.supplierBalancesDisplayEquival")}
              </p>
              <div className="mt-1 text-sm">
                <span className="text-muted-foreground">{t("factory-suppliers.youOwe")} </span>
                <span
                  className="font-bold tabular-nums text-destructive-soft-foreground"
                  data-testid="text-total-usd-owed"
                >
                  {"-" + formatUsd(model.totalUsdOwed, 2)}
                </span>
              </div>
              <div className="text-sm">
                <span className="text-muted-foreground">{t("factory-suppliers.owedToYou")} </span>
                <span
                  className="font-bold tabular-nums text-success-soft-foreground"
                  data-testid="text-total-usd-overpaid"
                >
                  {formatUsd(model.totalUsdOverpaid, 2)}
                </span>
              </div>
              {model.unpricedSupplierCount > 0 && (
                <p className="mt-1 text-[11px] text-warning-soft-foreground" role="alert">
                  {tNode("factory-suppliers.supplierSExcludedMissing", {
                    unpricedSupplierCount: model.unpricedSupplierCount,
                  })}
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Select value={model.activeFilter} onValueChange={(value) => model.setActiveFilter(value as SupplierFilter)}>
          <SupplierFilterTrigger />
          <SupplierFilterOptions />
        </Select>
        <IncludeOtwSection model={model} />
        <span className="ms-auto text-xs text-muted-foreground" aria-live="polite">
          {tNode("factory-suppliers.showingOfSuppliers", {
            count: visibleSuppliers.length,
            count2: model.filteredTopLevel.length,
          })}
        </span>
        <SuppliersDirectoryExport model={model} suppliers={visibleSuppliers} />
      </div>

      <div className="space-y-3" aria-label={t("factory-suppliers.supplierDirectory")}>
        {visibleSuppliers.map((supplier) => {
          // One rule for every supplier and broker: the inside statement's
          // signed pools as USD + Σ(native × Factory Settings rate).
          // Positive = we owe them (shown red, negative); negative = they owe us (green).
          const usdEquivalent = supplier.usdEquivalentBalance == null ? null : Number(supplier.usdEquivalentBalance);
          const missingRates = supplier.usdEquivalentMissingRates || [];
          const isBroker = !!model.subAccountsByParent[supplier.id]?.length || !!supplier.isBroker;
          const otwCount = supplier.otwByCurrency
            ? Object.values(supplier.otwByCurrency).reduce((left, right) => left + right, 0)
            : supplier.pendingContainers || 0;
          const kgNumber = parseFloat(supplier.totalKg || "0");
          const nonUsdBalances = (
            supplier.settlementBalances?.map((pool) => ({
              currencyCode: pool.currencyCode,
              balance: Number(pool.balance),
            })) ||
            supplier.currencyBalances ||
            []
          ).filter((balance) => balance.currencyCode !== "USD" && Math.abs(balance.balance) > 0.005);
          const openFx = (currencyCode: string, balance: number) => {
            const toId = supplier.parentId || supplier.id;
            const balanceString = balance.toFixed(2);
            model.setFxConversionForm({
              fromSupplierId: supplier.id,
              toSupplierId: toId,
              selectedCurrency: currencyCode,
              amount: balanceString,
              availableBalance: balanceString,
              supplierBalance: balanceString,
              commissionBalance: "0",
              fxRateToUsd: "",
              date: model.today,
              notes: "",
              effectiveDate: "",
            });
            model.setFxSourceType("supplier");
            model.setFxConversionOpen(true);
          };
          const openSupplier = () => {
            if (isBroker) model.setParentViewSupplierId(supplier.id);
            else model.setStatementSupplierId(supplier.id);
          };
          return (
            <div
              key={supplier.id}
              className="relative flex flex-col gap-3 overflow-hidden rounded-2xl border border-border bg-white/90 p-4 shadow-sm transition-colors hover:border-blue-300 hover:bg-blue-50/50 lg:flex-row lg:items-center lg:gap-4 dark:border-[hsl(var(--factory-hue)_41%_26%)] dark:bg-[hsl(var(--factory-hue)_52%_13%)]/90 dark:hover:border-blue-500/50 dark:hover:bg-[hsl(var(--factory-hue)_56%_18%)]"
            >
              <div
                className={
                  isBroker
                    ? "absolute inset-y-3 start-0 w-1 rounded-e-full bg-emerald-500"
                    : "absolute inset-y-3 start-0 w-1 rounded-e-full bg-blue-500"
                }
                aria-hidden="true"
              />
              <FactorySuppliersDirectoryIdentity
                isBroker={isBroker}
                supplier={supplier}
                otwCount={otwCount}
                kgNumber={kgNumber}
                model={model}
              />

              <SupplierDirectoryBalance supplierId={supplier.id} {...{ usdEquivalent, missingRates }} />
              <FactorySuppliersDirectoryActions
                openSupplier={openSupplier}
                supplier={supplier}
                model={model}
                isBroker={isBroker}
                nonUsdBalances={nonUsdBalances}
                openFx={openFx}
              />
            </div>
          );
        })}
        {visibleSuppliers.length === 0 && !model.isLoading && (
          <PageState title={t("factory-suppliers.noSuppliersFound")} icon={Package} className="border-0" />
        )}
      </div>

      <FactorySuppliersDialogBundle model={model} includeDeleteConfirm />
    </div>
  );
}

function IncludeOtwSection({ model }: { model: SuppliersModel }) {
  const { t } = useModuleTranslation(factorySuppliersCatalog);
  return (
    <div className="flex items-center gap-2 rounded-xl border border-border bg-white px-3 py-2 dark:border-[hsl(var(--factory-hue)_35%_33%)] dark:bg-[hsl(var(--factory-hue)_63%_14%)]">
      <Switch
        checked={model.listIncludeOtw}
        onCheckedChange={model.setListIncludeOtw}
        id="list-otw-toggle"
        data-testid="switch-include-otw"
      />
      <label htmlFor="list-otw-toggle" className="cursor-pointer select-none text-sm font-medium">
        {t("factory-suppliers.includeOtw")}
      </label>
      <Switch
        checked={model.showInactive}
        onCheckedChange={model.setShowInactive}
        id="list-inactive-toggle"
        data-testid="switch-show-inactive"
      />
      <label htmlFor="list-inactive-toggle" className="cursor-pointer select-none text-sm font-medium">
        {t("factory-suppliers.showInactive")}
      </label>
    </div>
  );
}

function SupplierDirectoryBalance({
  supplierId,
  usdEquivalent,
  missingRates,
}: {
  supplierId: number;
  usdEquivalent: number | null;
  missingRates: NonNullable<SuppliersModel["filteredTopLevel"][number]["usdEquivalentMissingRates"]>;
}) {
  const { t, tNode } = useModuleTranslation(factorySuppliersCatalog);
  const formatUsd = useDisplayUsdFormatter();
  return (
    <div
      className="min-w-0 space-y-1 text-start lg:max-w-[300px] lg:flex-[0_1_280px] lg:text-end"
      data-testid={`supplier-directory-balance-${supplierId}`}
    >
      <div className="text-xs text-muted-foreground">
        {usdEquivalent === null || Math.abs(usdEquivalent) <= 0.005
          ? t("factory-suppliers.balanceDisplayEquivalent")
          : usdEquivalent > 0
            ? t("factory-suppliers.youOweThisSupplier")
            : t("factory-suppliers.thisSupplierOwesYou")}
      </div>
      {usdEquivalent === null ? (
        <div className="text-xs text-warning-soft-foreground" role="alert">
          {tNode("factory-suppliers.setFxRateFor", {
            missingRates: missingRates.join(", ") || t("factory-suppliers.theOutstandingCurrency"),
          })}
        </div>
      ) : (
        <div
          className={`text-base font-bold tabular-nums ${
            usdEquivalent > 0.005
              ? "text-destructive-soft-foreground"
              : usdEquivalent < -0.005
                ? "text-success-soft-foreground"
                : "text-muted-foreground"
          }`}
          data-testid={`text-directory-usd-equivalent-${supplierId}`}
        >
          {Math.abs(usdEquivalent) <= 0.005
            ? formatUsd(0, 2)
            : `${usdEquivalent > 0 ? "-" : ""}${formatUsd(Math.abs(usdEquivalent), 2)}`}
        </div>
      )}
    </div>
  );
}

function SupplierFilterOptions() {
  const { t } = useModuleTranslation(factorySuppliersCatalog);
  return (
    <SelectContent>
      <SelectItem value="all">{t("factory-suppliers.all")}</SelectItem>
      <SelectItem value="brokers">{t("factory-suppliers.brokers")}</SelectItem>
      <SelectItem value="standalone">{t("factory-suppliers.standalone")}</SelectItem>
      <SelectItem value="with-balance">{t("factory-suppliers.withBalance")}</SelectItem>
      <SelectItem value="zero-balance">{t("factory-suppliers.zeroBalance")}</SelectItem>
      <SelectItem value="has-foreign">{t("factory-suppliers.hasForeignCurrency")}</SelectItem>
    </SelectContent>
  );
}

function SupplierFilterTrigger() {
  const { t } = useModuleTranslation(factorySuppliersCatalog);
  return (
    <SelectTrigger
      className="h-10 w-44 rounded-xl border-border bg-white dark:border-[hsl(var(--factory-hue)_35%_33%)] dark:bg-[hsl(var(--factory-hue)_63%_14%)]"
      aria-label={t("factory-suppliers.filter")}
      data-testid="select-supplier-filter"
    >
      <SelectValue />
    </SelectTrigger>
  );
}

function NewSupplierButton({ model }: { model: SuppliersModel }) {
  const { t } = useModuleTranslation(factorySuppliersCatalog);
  return (
    <Button
      className="h-10 shrink-0 rounded-xl bg-blue-600 px-4 font-semibold text-white shadow-md shadow-blue-600/15 hover:bg-blue-500 "
      onClick={() => {
        model.resetForm();
        model.setCreateOpen(true);
      }}
    >
      <Plus className="me-2 h-4 w-4" />
      {t("factory-suppliers.addSupplier")}
    </Button>
  );
}
