import { DataTable } from "@/components/ui/data-table";
import { Truck } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/page-state";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { ZeroBalanceNotice } from "@/pages/suppliers/ZeroBalanceNotice";
import { suppliersCatalog } from "@/i18n/catalog/suppliers";
import type { AnalyticsLegacyState } from "../useAnalyticsLegacy";
import type { SupplierBalanceRow } from "../supplierBalanceRows";
import { useSupplierBalances } from "../useSupplierBalances";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { analyticsCatalog, analyticsText } from "@/i18n/catalog/analytics";

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

function ledgerAmount(value: number | null) {
  if (value === null) return analyticsText("analytics.unavailable");
  return `${usd.format(Math.abs(value))}${value === 0 ? "" : value > 0 ? " Cr" : " Dr"}`;
}

function balanceColor(value: number | null) {
  if (value === null || value === 0) return "text-muted-foreground";
  return value > 0 ? "text-destructive-soft-foreground" : "text-success-soft-foreground";
}

function supplierAnalyticsResource(factory: boolean, companyType: string | undefined) {
  if (factory) return "factory.analytics";
  return companyType === "properties" ? "properties.analytics" : "erp.analytics";
}

export function SupplierBalancesPanel({ analytics }: { analytics: AnalyticsLegacyState }) {
  const { t } = useModuleTranslation(analyticsCatalog);
  const { t: supplierText } = useModuleTranslation(suppliersCatalog);
  const { factory, isError, isLoading, refetch, rows, showZero, toggleZero, total, zeroCount } =
    useSupplierBalances(analytics);
  const { selectedCompany } = analytics;
  const resource = supplierAnalyticsResource(factory, selectedCompany?.companyType);
  const renderRowsExportMenu = () => (
    <div className="flex flex-wrap items-center justify-between gap-3 -mx-6 px-6 pb-4 mb-4 border-b border-border">
      <SupplierBalancesSection />
      {!isLoading && !isError && selectedCompany && (
        <div className="flex flex-wrap items-center gap-4">
          <RowsExportMenu
            title={t("analytics.supplierBalances")}
            resource={resource}
            rows={rows}
            columns={[
              { header: t("analytics.supplierName"), value: (row) => row.name },
              { header: t("analytics.ledgerBalanceUsdCr"), value: (row) => row.balance, type: "number" },
              ...(factory
                ? [
                    {
                      header: t("analytics.statementUsdEquivalentPayable"),
                      value: (row: (typeof rows)[number]) =>
                        row.statementBalance === null ? null : -row.statementBalance,
                      type: "number" as const,
                    },
                  ]
                : []),
            ]}
            footer={factory ? [t("analytics.total2"), total, null] : [t("analytics.total2"), total]}
            data-testid="button-export-analytics-suppliers"
          />
          <div className="text-end">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              {t("analytics.netLedgerBalance")}
            </p>
            <p className={`text-2xl font-bold font-mono tabular-nums ${balanceColor(total)}`}>{ledgerAmount(total)}</p>
          </div>
        </div>
      )}
    </div>
  );
  return (
    <Card>
      <CardContent className="p-6">
        {renderRowsExportMenu()}
        {!isError && <ZeroBalanceNotice count={zeroCount} shown={showZero} onToggle={toggleZero} />}
        {isError ? (
          <ErrorState onAction={() => void refetch()} actionLabel={t("analytics.tryAgain")} />
        ) : isLoading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <EmptyState
            title={zeroCount > 0 ? supplierText("suppliers.allZeroBalance") : t("analytics.noSuppliersFound")}
          />
        ) : (
          <SupplierBalancesTable rows={rows} total={total} factory={factory} />
        )}
      </CardContent>
    </Card>
  );
}

function SupplierBalancesSection() {
  const { t } = useModuleTranslation(analyticsCatalog);
  return (
    <div className="flex items-center gap-3">
      <div className="flex h-8 w-8 items-center justify-center rounded-md bg-primary/10 text-primary">
        <Truck className="h-4 w-4" />
      </div>
      <div>
        <h4 className="font-semibold text-base">{t("analytics.supplierBalances")}</h4>
        <p className="text-sm text-muted-foreground">{t("analytics.currentPosted")}</p>
      </div>
    </div>
  );
}

function SupplierBalancesTable({
  rows,
  total,
  factory,
}: {
  rows: SupplierBalanceRow[];
  total: number | null;
  factory: boolean;
}) {
  const { t } = useModuleTranslation(analyticsCatalog);
  return (
    <div className="table-responsive">
      <DataTable
        footerWhenEmpty
        rows={rows}
        rowKey={(row) => row.id}
        rowProps={(row) => ({ "data-testid": `analytics-supplier-${row.id}` })}
        columns={[
          {
            id: "supplierName",
            header: t("analytics.supplierName"),
            className: "font-medium",
            cell: (row) => row.name,
            footer: t("analytics.totalLabel"),
            footerClassName: "font-semibold",
          },
          {
            id: "ledgerBalanceUsd",
            header: t("analytics.ledgerBalanceUsd"),
            align: "end",
            className: (row) => `font-mono tabular-nums ${balanceColor(row.balance)}`,
            cell: (row) => ledgerAmount(row.balance),
            footer: ledgerAmount(total),
            footerClassName: `font-bold font-mono ${balanceColor(total)}`,
          },
          factory && {
            id: "statementUsd",
            header: t("analytics.statementUsd"),
            align: "end",
            className: (row) => `font-mono tabular-nums ${balanceColor(row.statementBalance)}`,
            cell: (row) =>
              row.statementBalance === null ? t("analytics.unavailable") : usd.format(-row.statementBalance || 0),
          },
        ]}
      />
    </div>
  );
}
