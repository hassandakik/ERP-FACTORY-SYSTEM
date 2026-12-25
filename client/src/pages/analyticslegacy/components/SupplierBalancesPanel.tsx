import { useQuery } from "@tanstack/react-query";
import { Truck } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/page-state";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import type { SupplierWithStats } from "@/pages/suppliers/supplierDisplay";
import type { SupplierWithBalance } from "@/pages/factory/factory-suppliers/factorySupplierTypes";
import type { AnalyticsLegacyState } from "../useAnalyticsLegacy";
import {
  erpSupplierBalanceRows,
  factorySupplierBalanceRows,
  supplierBalanceTotal,
  withoutZeroBalances,
} from "../supplierBalanceRows";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { analyticsCatalog } from "@/i18n/catalog/analytics";

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

function ledgerAmount(value: number | null) {
  if (value === null) return "Unavailable";
  return `${usd.format(Math.abs(value))}${value === 0 ? "" : value > 0 ? " Cr" : " Dr"}`;
}

function balanceColor(value: number | null) {
  if (value === null || value === 0) return "text-muted-foreground";
  return value > 0 ? "text-destructive-soft-foreground" : "text-success-soft-foreground";
}

export function SupplierBalancesPanel({ analytics }: { analytics: AnalyticsLegacyState }) {
  const { t } = useModuleTranslation(analyticsCatalog);
  const { appMode, selectedCompany, modeApiRequest } = analytics;
  const factory = appMode === "factory";
  const path = factory ? "/api/factory/suppliers/with-balances" : "/api/suppliers/stats";
  const {
    data: suppliers = [],
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: [path, selectedCompany?.id, "analytics-supplier-balances"],
    queryFn: async () => {
      const response = await modeApiRequest("GET", factory ? `${path}?includeOtw=false` : path);
      if (!response.ok) throw new Error("Failed to fetch supplier balances");
      if (factory) return factorySupplierBalanceRows((await response.json()) as SupplierWithBalance[]);
      return erpSupplierBalanceRows((await response.json()) as SupplierWithStats[]);
    },
    enabled: selectedCompany?.id != null,
  });

  const properties = !factory && selectedCompany?.companyType === "properties";
  const rows = properties ? withoutZeroBalances(suppliers) : suppliers;
  const total = supplierBalanceTotal(suppliers);
  const resource = factory ? "factory.analytics" : properties ? "properties.analytics" : "erp.analytics";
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
              { header: "Supplier Name", value: (row) => row.name },
              { header: "Ledger Balance (USD, Cr positive)", value: (row) => row.balance, type: "number" },
              ...(factory
                ? [
                    {
                      header: "Statement (USD equivalent, payable negative)",
                      value: (row: (typeof rows)[number]) =>
                        row.statementBalance === null ? null : -row.statementBalance,
                      type: "number" as const,
                    },
                  ]
                : []),
            ]}
            footer={factory ? ["Total", total, null] : ["Total", total]}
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
        {isError ? (
          <ErrorState onAction={() => void refetch()} actionLabel="Try again" />
        ) : isLoading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <EmptyState title={t("analytics.noSuppliersFound")} />
        ) : (
          <div className="table-responsive">
            <Table mobileLayout="cards">
              <TableHeader>
                <TableRow>
                  <TableHead>{t("analytics.supplierName")}</TableHead>
                  <TableHead className="text-end">{t("analytics.ledgerBalanceUsd")}</TableHead>
                  {factory && <TableHead className="text-end">{t("analytics.statementUsd")}</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.id} data-testid={`analytics-supplier-${row.id}`}>
                    <TableCell className="font-medium">{row.name}</TableCell>
                    <TableCell className={`text-end font-mono tabular-nums ${balanceColor(row.balance)}`}>
                      {ledgerAmount(row.balance)}
                    </TableCell>
                    {factory && (
                      <TableCell className={`text-end font-mono tabular-nums ${balanceColor(row.statementBalance)}`}>
                        {row.statementBalance === null
                          ? t("analytics.unavailable")
                          : usd.format(-row.statementBalance || 0)}
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
              <TableFooter>
                <TableRow>
                  <TableCell className="font-semibold">{t("analytics.totalLabel")}</TableCell>
                  <TableCell className={`text-end font-bold font-mono ${balanceColor(total)}`}>
                    {ledgerAmount(total)}
                  </TableCell>
                  {factory && <TableCell />}
                </TableRow>
              </TableFooter>
            </Table>
          </div>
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
