import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { useQuery } from "@tanstack/react-query";
import { ErrorState } from "@/components/ui/page-state";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { BarChart3, Package, Boxes } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { PageHeader } from "@/components/PageHeader";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { formatNumber } from "@/lib/formatNumber";
import type { FactoryMixBatch } from "@shared/schema";
import { ProductionSummaryKpiCards } from "./ProductionSummaryKpiCards";
import { ProductionSummaryToday } from "./ProductionSummaryToday";
import { ProductionSummaryWeekMonth } from "./ProductionSummaryWeekMonth";
import {
  getToday,
  getWeekStart,
  getMonthStart,
  filterBalesByDate,
  type RawStockRow,
  type ProductionBaleRow,
} from "./ProductionSummaryHelpers";
import { API } from "@/lib/api/endpoints";

const batchColumns = defineLoadedTableColumns(
  ["batch", "total", "used", "remaining", "utilization"] as const,
  { batch: "Batch", total: "Total (kg)", used: "Used (kg)", remaining: "Remaining (kg)", utilization: "Utilization (%)" },
  { batch: "text", total: "number", used: "number", remaining: "number", utilization: "number" },
  { batch: (r: FactoryMixBatch) => r.name || r.batchCode, total: (r: FactoryMixBatch) => String(Number(r.totalWeightKg || 0)),
    used: (r: FactoryMixBatch) => String(Number(r.usedKg || 0)), remaining: (r: FactoryMixBatch) => String(Number(r.totalWeightKg || 0) - Number(r.usedKg || 0)),
    utilization: (r: FactoryMixBatch) => String(Number(r.totalWeightKg || 0) > 0 ? Math.min(Number(r.usedKg || 0) / Number(r.totalWeightKg) * 100, 100) : 0) }
);
const rawColumns = defineLoadedTableColumns(
  ["container", "received", "used", "remaining"] as const,
  { container: "Supplier / Container", received: "Received (kg)", used: "Used (kg)", remaining: "Remaining (kg)" },
  { container: "text", received: "number", used: "number", remaining: "number" },
  { container: (r: RawStockRow) => r.containerNumber || r.supplierName || null, received: (r: RawStockRow) => String(Number(r.receivedKg || 0)),
    used: (r: RawStockRow) => String(Number(r.usedKg || 0)), remaining: (r: RawStockRow) => String(Number(r.remainingKg || 0)) }
);

export default function ProductionSummary() {
  const { selectedCompany } = useCompany();
  const {
    data: balesData,
    isLoading: balesLoading,
    isError: balesError,
    refetch: refetchBales,
  } = useQuery<ProductionBaleRow[]>({
    queryKey: companyQueryKey(API.factory.bales.path, selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
  });

  const {
    data: mixBatches,
    isLoading: batchesLoading,
    isError: batchesError,
    refetch: refetchBatches,
  } = useQuery<FactoryMixBatch[]>({
    queryKey: companyQueryKey("/api/factory/mix-batches?profile=summary", selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
  });

  const {
    data: rawStock,
    isLoading: rawStockLoading,
    isError: rawStockError,
    refetch: refetchRawStock,
  } = useQuery<RawStockRow[]>({
    queryKey: companyQueryKey(API.factory.rawStock.path, selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
  });

  const isLoading = balesLoading || batchesLoading || rawStockLoading;
  const activeRows = (mixBatches ?? []).filter((row) => row.status === "ACTIVE");
  const batchRules = useToolbarColumnRules(batchesLoading || batchesError ? [] : activeRows, batchColumns,
    JSON.stringify([selectedCompany?.id, selectedCompany?.role, batchesLoading, batchesError]), "production-summary-batches", "Batch utilization filters");
  const rawRules = useToolbarColumnRules(rawStockLoading || rawStockError ? [] : rawStock ?? [], rawColumns,
    JSON.stringify([selectedCompany?.id, selectedCompany?.role, rawStockLoading, rawStockError]), "production-summary-raw", "Raw stock filters");

  if (isLoading) {
    return (
      <div className="space-y-6" data-testid="loading-skeleton">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-28 w-full" />
          ))}
        </div>
        <Skeleton className="h-32 w-full" />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
        <Skeleton className="h-64 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if ((balesError && !balesData) || (batchesError && !mixBatches) || (rawStockError && !rawStock)) {
    return (
      <ErrorState
        onAction={() => {
          void refetchBales();
          void refetchBatches();
          void refetchRawStock();
        }}
        actionLabel="Try again"
      />
    );
  }

  const allBales = balesData || [];
  const allBatches = mixBatches || [];
  const allRawStock = rawStock || [];

  const totalBalesCount = allBales.length;
  const totalWeightProduced = allBales.reduce((sum, row) => sum + parseFloat(row.bale.weightKg || "0"), 0);
  const activeBatches = allBatches.filter((b) => b.status === "ACTIVE");
  const activeBatchCount = activeBatches.length;
  const rawStockAvailable = allRawStock.reduce((sum, r) => sum + parseFloat(r.remainingKg || "0"), 0);

  const today = getToday();
  const weekStart = getWeekStart();
  const monthStart = getMonthStart();

  const todayBales = filterBalesByDate(allBales, today);
  const todayCount = todayBales.length;
  const todayWeight = todayBales.reduce((sum, row) => sum + parseFloat(row.bale.weightKg || "0"), 0);

  const weekBales = filterBalesByDate(allBales, weekStart);
  const weekCount = weekBales.length;
  const weekWeight = weekBales.reduce((sum, row) => sum + parseFloat(row.bale.weightKg || "0"), 0);

  const monthBales = filterBalesByDate(allBales, monthStart);
  const monthCount = monthBales.length;
  const monthWeight = monthBales.reduce((sum, row) => sum + parseFloat(row.bale.weightKg || "0"), 0);

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3 flex-wrap">
        <BarChart3 className="h-6 w-6 text-muted-foreground" />
        <PageHeader title="Production Summary">
          <RowsExportMenu
            title="Production Summary"
            sheetName="Batch Utilization"
            rows={activeBatches}
            columns={[
              { header: "Batch", value: (batch) => batch.name || batch.batchCode },
              { header: "Total (kg)", value: (batch) => parseFloat(batch.totalWeightKg || "0"), type: "number" },
              { header: "Used (kg)", value: (batch) => parseFloat(batch.usedKg || "0"), type: "number" },
              {
                header: "Remaining (kg)",
                value: (batch) => parseFloat(batch.totalWeightKg || "0") - parseFloat(batch.usedKg || "0"),
                type: "number",
              },
              {
                header: "Utilization",
                value: (batch) => {
                  const total = parseFloat(batch.totalWeightKg || "0");
                  const used = parseFloat(batch.usedKg || "0");
                  return `${(total > 0 ? Math.min((used / total) * 100, 100) : 0).toFixed(0)}%`;
                },
              },
            ]}
            extraSheets={[
              {
                name: "Raw Stock Status",
                rows: allRawStock,
                columns: [
                  { header: "Container", value: (row: RawStockRow) => row.containerNumber || row.supplierName || "" },
                  {
                    header: "Received (kg)",
                    value: (row: RawStockRow) => parseFloat(row.receivedKg || "0"),
                    type: "number",
                  },
                  { header: "Used (kg)", value: (row: RawStockRow) => parseFloat(row.usedKg || "0"), type: "number" },
                  {
                    header: "Remaining (kg)",
                    value: (row: RawStockRow) => parseFloat(row.remainingKg || "0"),
                    type: "number",
                  },
                  { header: "Cost/kg", value: (row: RawStockRow) => parseFloat(row.costPerKg || "0"), type: "number" },
                ],
              },
            ]}
            resource="factory.production"
          />
        </PageHeader>
      </div>

      <ProductionSummaryKpiCards
        totalBalesCount={totalBalesCount}
        totalWeightProduced={totalWeightProduced}
        activeBatchCount={activeBatchCount}
        rawStockAvailable={rawStockAvailable}
      />

      <ProductionSummaryToday todayCount={todayCount} todayWeight={todayWeight} />

      <ProductionSummaryWeekMonth
        weekCount={weekCount}
        weekWeight={weekWeight}
        monthCount={monthCount}
        monthWeight={monthWeight}
      />

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2 flex-wrap">
            <Boxes className="h-4 w-4 text-muted-foreground" />
            <CardTitle className="text-base">Batch Utilization</CardTitle>
          </div>
        </CardHeader>
        <CardContent>
          {batchRules.controls}
          {batchRules.noMatches && <p className="text-sm text-muted-foreground">No batches match the column filters.</p>}
          {activeBatches.length > 0 ? (
            <div className="overflow-x-auto">
              <Table mobileLayout="cards">
                <TableHeader className="sticky top-0 z-30 bg-background">
                  <TableRow>
                    <TableHead>Batch</TableHead>
                    <TableHead className="text-end">Total (kg)</TableHead>
                    <TableHead className="text-end">Used (kg)</TableHead>
                    <TableHead className="text-end">Remaining (kg)</TableHead>
                    <TableHead className="min-w-[150px]">Utilization</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(batchesError ? activeBatches : batchRules.filteredRows).map((batch) => {
                    const total = parseFloat(batch.totalWeightKg || "0");
                    const used = parseFloat(batch.usedKg || "0");
                    const remaining = total - used;
                    const utilization = total > 0 ? Math.min((used / total) * 100, 100) : 0;
                    return (
                      <TableRow key={batch.id} data-testid={`row-batch-util-${batch.id}`}>
                        <TableCell className="font-medium" data-testid={`text-batch-name-${batch.id}`}>
                          {batch.name || batch.batchCode}
                        </TableCell>
                        <TableCell className="text-end font-mono">{formatNumber(total)}</TableCell>
                        <TableCell className="text-end font-mono">{formatNumber(used)}</TableCell>
                        <TableCell className="text-end font-mono">{formatNumber(remaining)}</TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <Progress value={utilization} className="h-2 flex-1" aria-label="Utilization" />
                            <Badge variant="secondary" data-testid={`badge-util-${batch.id}`}>
                              {utilization.toFixed(0)}%
                            </Badge>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground text-center py-6" data-testid="text-no-active-batches">
              No active batches
            </p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2 flex-wrap">
            <Package className="h-4 w-4 text-muted-foreground" />
            <CardTitle className="text-base">Raw Stock Status</CardTitle>
          </div>
        </CardHeader>
        <CardContent>
          {rawRules.controls}
          {rawRules.noMatches && <p className="text-sm text-muted-foreground">No stock rows match the column filters.</p>}
          {allRawStock.length > 0 ? (
            <div className="overflow-x-auto">
              <Table mobileLayout="cards">
                <TableHeader className="sticky top-0 z-30 bg-background">
                  <TableRow>
                    <TableHead>Supplier / Container</TableHead>
                    <TableHead className="text-end">Received (kg)</TableHead>
                    <TableHead className="text-end">Used (kg)</TableHead>
                    <TableHead className="text-end">Remaining (kg)</TableHead>
                    <TableHead className="text-end">Cost/kg</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(rawStockError ? allRawStock : rawRules.filteredRows).map((row) => {
                    const remaining = parseFloat(row.remainingKg || "0");
                    return (
                      <TableRow key={row.id ?? JSON.stringify([row.supplierId, row.supplierName, row.sourceType, row.categoryId])} data-testid={`row-raw-stock-${row.id ?? row.supplierId}`}>
                        <TableCell className="font-medium" data-testid={`text-container-${row.id}`}>
                          {row.containerNumber || row.supplierName || "—"}
                        </TableCell>
                        <TableCell className="text-end font-mono">
                          {formatNumber(parseFloat(row.receivedKg || "0"))}
                        </TableCell>
                        <TableCell className="text-end font-mono">
                          {formatNumber(parseFloat(row.usedKg || "0"))}
                        </TableCell>
                        <TableCell className="text-end font-mono">
                          <Badge variant={remaining <= 0 ? "secondary" : "default"}>{formatNumber(remaining)}</Badge>
                        </TableCell>
                        <TableCell className="text-end font-mono text-muted-foreground">
                          ${parseFloat(row.costPerKg || "0").toFixed(4)}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground text-center py-6" data-testid="text-no-raw-stock">
              No raw stock entries
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
