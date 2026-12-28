import type { DataTableColumn } from "@/components/ui/data-table";
import { ReportPeriodFilter } from "@/components/ui/report-period-filter";
import { type PeriodFilterValue } from "@/components/ui/period-filter";
import { useState } from "react";
import { ErrorState, LoadingState } from "@/components/ui/page-state";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable } from "@/components/ui/data-table";

import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/PageHeader";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";

import { toIsoLocalDate } from "@/lib/format/dates";
import { formatNumber } from "@/lib/format/numbers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySuppliersCatalog, FactorySuppliersMessage } from "@/i18n/catalog/factory-suppliers";
interface SupplierScore {
  supplierName: string;
  totalKg: number;
  wasteKg: number;
  /** Named as /api/factory/suppliers/score sends it. */
  wastePct: number;
  avgCostPerKg: number;
  outputBales: number;
  score: number;
}

function getDefaultDateRange(): PeriodFilterValue {
  const to = new Date();
  const from = new Date();
  from.setDate(from.getDate() - 90);
  return {
    fromDate: toIsoLocalDate(from),
    toDate: toIsoLocalDate(to),
    preset: "custom",
  };
}

function getScoreVariant(score: number): "default" | "secondary" | "destructive" | "outline" {
  if (score >= 70) return "default";
  if (score >= 40) return "secondary";
  return "destructive";
}

function getScoreClass(score: number): string {
  if (score >= 70) return "bg-green-600 text-white";
  if (score >= 40) return "bg-yellow-500 text-white";
  return "";
}

const SUPPLIER_SCOREBOARD_COLUMNS: DataTableColumn<SupplierScore>[] = [
  {
    id: "rank",
    header: <FactorySuppliersMessage k="factory-suppliers.rank" />,
    cell: (_supplier, idx) => (
      <Badge variant="outline" data-testid={`text-rank-${idx}`}>
        {idx + 1}
      </Badge>
    ),
  },
  {
    id: "supplierName",
    header: <FactorySuppliersMessage k="factory-suppliers.supplierName2" />,
    className: "font-medium",
    cellProps: (_supplier, idx) => ({ "data-testid": `text-supplier-name-${idx}` }),
    cell: (supplier) => supplier.supplierName,
  },
  {
    id: "totalKg",
    header: <FactorySuppliersMessage k="factory-suppliers.totalKg" />,
    className: "font-mono",
    cellProps: (_supplier, idx) => ({ "data-testid": `text-total-kg-${idx}` }),
    cell: (supplier) => supplier.totalKg.toFixed(1),
  },
  {
    id: "wasteKg",
    header: <FactorySuppliersMessage k="factory-suppliers.wasteKg" />,
    className: "font-mono",
    cellProps: (_supplier, idx) => ({ "data-testid": `text-waste-kg-${idx}` }),
    cell: (supplier) => supplier.wasteKg.toFixed(1),
  },
  {
    id: "wastePercent",
    header: <FactorySuppliersMessage k="factory-suppliers.waste" />,
    className: "font-mono",
    cellProps: (_supplier, idx) => ({ "data-testid": `text-waste-percent-${idx}` }),
    cell: (supplier) => <>{supplier.wastePct.toFixed(1)}%</>,
  },
  {
    id: "avgCostKg",
    header: <FactorySuppliersMessage k="factory-suppliers.avgCostKg" />,
    className: "font-mono",
    cellProps: (_supplier, idx) => ({ "data-testid": `text-avg-cost-${idx}` }),
    cell: (supplier) => (
      <>${formatNumber(supplier.avgCostPerKg ?? 0, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}</>
    ),
  },
  {
    id: "outputBales",
    header: <FactorySuppliersMessage k="factory-suppliers.outputBales" />,
    className: "font-mono",
    cellProps: (_supplier, idx) => ({ "data-testid": `text-output-bales-${idx}` }),
    cell: (supplier) => supplier.outputBales,
  },
  {
    id: "score",
    header: <FactorySuppliersMessage k="factory-suppliers.score" />,
    cellProps: (_supplier, idx) => ({ "data-testid": `text-score-${idx}` }),
    cell: (supplier) => (
      <Badge variant={getScoreVariant(supplier.score)} className={getScoreClass(supplier.score)}>
        {supplier.score.toFixed(1)}
      </Badge>
    ),
  },
];

export default function FactorySupplierScoreboard() {
  const { t, tNode } = useModuleTranslation(factorySuppliersCatalog);
  const [period, setPeriod] = useState(getDefaultDateRange);
  const { fromDate: from, toDate: to } = period;

  const query = useQuery<SupplierScore[]>({
    queryKey: ["/api/factory/suppliers/score", from, to],
    queryFn: async () => {
      const res = await fetch(`/api/factory/suppliers/score?from=${from}&to=${to}`, { credentials: "include" });
      if (!res.ok) throw new Error(t("factory-suppliers.failedToLoadSupplier"));
      return res.json();
    },
  });

  const data = query.data ?? [];
  const totalSuppliers = data.length;
  const avgScore = totalSuppliers > 0 ? data.reduce((sum, s) => sum + s.score, 0) / totalSuppliers : 0;
  const bestSupplier = totalSuppliers > 0 ? data.reduce((best, s) => (s.score > best.score ? s : best), data[0]) : null;
  const worstSupplier =
    totalSuppliers > 0 ? data.reduce((worst, s) => (s.score < worst.score ? s : worst), data[0]) : null;

  const renderLoadingState = () =>
    query.isLoading ? (
      <LoadingState title={t("factory-suppliers.loadingSupplierScores")} data-testid="loading-spinner" />
    ) : query.isError && !query.data ? (
      <ErrorState onAction={() => void query.refetch()} actionLabel={t("factory-suppliers.tryAgain")} />
    ) : !Array.isArray(data) || data.length === 0 ? (
      <div className="text-center py-8">
        <p className="text-muted-foreground" data-testid="text-no-data">
          {t("factory-suppliers.noSupplierDataFor")}
        </p>
      </div>
    ) : (
      <div className="table-responsive">
        <DataTable
          columns={SUPPLIER_SCOREBOARD_COLUMNS}
          rows={data}
          rowKey={(supplier, idx) => supplier.supplierName ?? idx}
          rowProps={(_supplier, idx) => ({ "data-testid": `row-supplier-${idx}` })}
        />
      </div>
    );
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <PageHeader
            title={t("factory-suppliers.supplierScoreboard")}
            subtitle={t("factory-suppliers.supplierPerformanceRankingAnd")}
          />
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          <ReportPeriodFilter value={period} onChange={setPeriod} requireBoundedRange />
          <RowsExportMenu
            title={t("factory-suppliers.supplierScoreboard")}
            period={{ from, to }}
            rows={Array.isArray(data) ? data : []}
            columns={[
              { header: t("factory-suppliers.rank"), value: (s) => data.indexOf(s) + 1, type: "number" },
              { header: t("factory-suppliers.supplierName2"), value: (s) => s.supplierName },
              { header: t("factory-suppliers.totalKg"), value: (s) => Number(s.totalKg.toFixed(1)), type: "number" },
              { header: t("factory-suppliers.wasteKg"), value: (s) => Number(s.wasteKg.toFixed(1)), type: "number" },
              { header: t("factory-suppliers.waste"), value: (s) => Number(s.wastePct.toFixed(1)), type: "number" },
              { header: t("factory-suppliers.avgCostKgUsd"), value: (s) => s.avgCostPerKg ?? 0, type: "number" },
              { header: t("factory-suppliers.outputBales"), value: (s) => s.outputBales, type: "number" },
              { header: t("factory-suppliers.score"), value: (s) => Number(s.score.toFixed(1)), type: "number" },
            ]}
            resource="factory.analytics"
            className="self-end"
            data-testid="button-export-supplier-scoreboard"
          />
        </div>
      </div>

      <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
        <TotalSuppliersCard totalSuppliers={totalSuppliers} />
        <Card data-testid="card-avg-score">
          <CardHeader className="flex flex-row items-center justify-between gap-1 space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">{t("factory-suppliers.avgScore")}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold" data-testid="text-avg-score">
              {avgScore.toFixed(1)}
            </div>
          </CardContent>
        </Card>
        <Card data-testid="card-best-supplier">
          <CardHeader className="flex flex-row items-center justify-between gap-1 space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">{t("factory-suppliers.bestSupplier")}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold truncate" data-testid="text-best-supplier">
              {bestSupplier ? bestSupplier.supplierName : "—"}
            </div>
            {bestSupplier && (
              <p className="text-xs text-muted-foreground" data-testid="text-best-score">
                {tNode("factory-suppliers.score2", { score: bestSupplier.score.toFixed(1) })}
              </p>
            )}
          </CardContent>
        </Card>
        <Card data-testid="card-worst-supplier">
          <CardHeader className="flex flex-row items-center justify-between gap-1 space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">{t("factory-suppliers.worstSupplier")}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold truncate" data-testid="text-worst-supplier">
              {worstSupplier ? worstSupplier.supplierName : "—"}
            </div>
            {worstSupplier && (
              <p className="text-xs text-muted-foreground" data-testid="text-worst-score">
                {tNode("factory-suppliers.score2", { score: worstSupplier.score.toFixed(1) })}
              </p>
            )}
          </CardContent>
        </Card>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>{t("factory-suppliers.supplierRankings")}</CardTitle>
        </CardHeader>
        <CardContent>{renderLoadingState()}</CardContent>
      </Card>
    </div>
  );
}

function TotalSuppliersCard({ totalSuppliers }: { totalSuppliers: number }) {
  const { t } = useModuleTranslation(factorySuppliersCatalog);
  return (
    <Card data-testid="card-total-suppliers">
      <CardHeader className="flex flex-row items-center justify-between gap-1 space-y-0 pb-2">
        <CardTitle className="text-sm font-medium">{t("factory-suppliers.totalSuppliers")}</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-bold" data-testid="text-total-suppliers">
          {totalSuppliers}
        </div>
      </CardContent>
    </Card>
  );
}
