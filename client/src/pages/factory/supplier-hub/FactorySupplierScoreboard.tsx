import { ReportPeriodFilter } from "@/components/ui/report-period-filter";
import { type PeriodFilterValue } from "@/components/ui/period-filter";
import { useState } from "react";
import { ErrorState, LoadingState } from "@/components/ui/page-state";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/PageHeader";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";

import { toIsoLocalDate } from "@/lib/format/dates";
import { formatNumber } from "@/lib/format/numbers";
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

export default function FactorySupplierScoreboard() {
  const [period, setPeriod] = useState(getDefaultDateRange);
  const { fromDate: from, toDate: to } = period;

  const query = useQuery<SupplierScore[]>({
    queryKey: ["/api/factory/suppliers/score", from, to],
    queryFn: async () => {
      const res = await fetch(`/api/factory/suppliers/score?from=${from}&to=${to}`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to load supplier scores");
      return res.json();
    },
  });

  const data = query.data ?? [];
  const totalSuppliers = data.length;
  const avgScore = totalSuppliers > 0 ? data.reduce((sum, s) => sum + s.score, 0) / totalSuppliers : 0;
  const bestSupplier = totalSuppliers > 0 ? data.reduce((best, s) => (s.score > best.score ? s : best), data[0]) : null;
  const worstSupplier =
    totalSuppliers > 0 ? data.reduce((worst, s) => (s.score < worst.score ? s : worst), data[0]) : null;

  const renderLoadingState = () => query.isLoading ? (
            <LoadingState title="Loading supplier scores..." data-testid="loading-spinner" />
          ) : query.isError && !query.data ? (
            <ErrorState onAction={() => void query.refetch()} actionLabel="Try again" />
          ) : !Array.isArray(data) || data.length === 0 ? (
            <div className="text-center py-8">
              <p className="text-muted-foreground" data-testid="text-no-data">
                No supplier data for selected range
              </p>
            </div>
          ) : (
            <div className="table-responsive">
              <Table mobileLayout="cards">
                <TableHeader className="sticky top-0 z-30 bg-background">
                  <TableRow>
                    <TableHead>Rank</TableHead>
                    <TableHead>Supplier Name</TableHead>
                    <TableHead>Total KG</TableHead>
                    <TableHead>Waste KG</TableHead>
                    <TableHead>Waste %</TableHead>
                    <TableHead>Avg Cost/KG</TableHead>
                    <TableHead>Output Bales</TableHead>
                    <TableHead>Score</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.map((supplier, idx) => (
                    <TableRow key={supplier.supplierName ?? idx} data-testid={`row-supplier-${idx}`}>
                      <TableCell>
                        <Badge variant="outline" data-testid={`text-rank-${idx}`}>
                          {idx + 1}
                        </Badge>
                      </TableCell>
                      <TableCell className="font-medium" data-testid={`text-supplier-name-${idx}`}>
                        {supplier.supplierName}
                      </TableCell>
                      <TableCell className="font-mono" data-testid={`text-total-kg-${idx}`}>
                        {supplier.totalKg.toFixed(1)}
                      </TableCell>
                      <TableCell className="font-mono" data-testid={`text-waste-kg-${idx}`}>
                        {supplier.wasteKg.toFixed(1)}
                      </TableCell>
                      <TableCell className="font-mono" data-testid={`text-waste-percent-${idx}`}>
                        {supplier.wastePct.toFixed(1)}%
                      </TableCell>
                      <TableCell className="font-mono" data-testid={`text-avg-cost-${idx}`}>
                        $
                        {formatNumber((supplier.avgCostPerKg ?? 0), { minimumFractionDigits: 0, maximumFractionDigits: 2 })}
                      </TableCell>
                      <TableCell className="font-mono" data-testid={`text-output-bales-${idx}`}>
                        {supplier.outputBales}
                      </TableCell>
                      <TableCell data-testid={`text-score-${idx}`}>
                        <Badge variant={getScoreVariant(supplier.score)} className={getScoreClass(supplier.score)}>
                          {supplier.score.toFixed(1)}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          );
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <PageHeader title="Supplier Scoreboard" subtitle="Supplier performance ranking and scoring" />
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          <ReportPeriodFilter value={period} onChange={setPeriod} requireBoundedRange />
          <RowsExportMenu
            title="Supplier Scoreboard"
            period={{ from, to }}
            rows={Array.isArray(data) ? data : []}
            columns={[
              { header: "Rank", value: (s) => data.indexOf(s) + 1, type: "number" },
              { header: "Supplier Name", value: (s) => s.supplierName },
              { header: "Total KG", value: (s) => Number(s.totalKg.toFixed(1)), type: "number" },
              { header: "Waste KG", value: (s) => Number(s.wasteKg.toFixed(1)), type: "number" },
              { header: "Waste %", value: (s) => Number(s.wastePct.toFixed(1)), type: "number" },
              { header: "Avg Cost/KG (USD)", value: (s) => s.avgCostPerKg ?? 0, type: "number" },
              { header: "Output Bales", value: (s) => s.outputBales, type: "number" },
              { header: "Score", value: (s) => Number(s.score.toFixed(1)), type: "number" },
            ]}
            resource="factory.analytics"
            className="self-end"
            data-testid="button-export-supplier-scoreboard"
          />
        </div>
      </div>

      <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
        <Card data-testid="card-total-suppliers">
          <CardHeader className="flex flex-row items-center justify-between gap-1 space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Suppliers</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold" data-testid="text-total-suppliers">
              {totalSuppliers}
            </div>
          </CardContent>
        </Card>
        <Card data-testid="card-avg-score">
          <CardHeader className="flex flex-row items-center justify-between gap-1 space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Avg Score</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold" data-testid="text-avg-score">
              {avgScore.toFixed(1)}
            </div>
          </CardContent>
        </Card>
        <Card data-testid="card-best-supplier">
          <CardHeader className="flex flex-row items-center justify-between gap-1 space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Best Supplier</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold truncate" data-testid="text-best-supplier">
              {bestSupplier ? bestSupplier.supplierName : "—"}
            </div>
            {bestSupplier && (
              <p className="text-xs text-muted-foreground" data-testid="text-best-score">
                Score: {bestSupplier.score.toFixed(1)}
              </p>
            )}
          </CardContent>
        </Card>
        <Card data-testid="card-worst-supplier">
          <CardHeader className="flex flex-row items-center justify-between gap-1 space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Worst Supplier</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold truncate" data-testid="text-worst-supplier">
              {worstSupplier ? worstSupplier.supplierName : "—"}
            </div>
            {worstSupplier && (
              <p className="text-xs text-muted-foreground" data-testid="text-worst-score">
                Score: {worstSupplier.score.toFixed(1)}
              </p>
            )}
          </CardContent>
        </Card>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Supplier Rankings</CardTitle>
        </CardHeader>
        <CardContent>
          {renderLoadingState()}
        </CardContent>
      </Card>
    </div>
  );
}
