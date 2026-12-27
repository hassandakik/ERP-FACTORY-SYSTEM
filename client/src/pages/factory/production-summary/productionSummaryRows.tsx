import { formatUsd } from "@/lib/moneyDisplay";
// Extracted from ./ProductionSummary.tsx
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import type { DataTableColumn } from "@/components/ui/data-table";
import type { FactoryMixBatch } from "@shared/schema";
import { Skeleton } from "@/components/ui/skeleton";
import { formatNumber } from "@/lib/format";
import { type RawStockRow } from "./ProductionSummaryHelpers";
import { factoryProductionText } from "@/i18n/catalog/factory-production";
import { sumRows } from "@/lib/sumRows";

const kilograms = (value: string | null | undefined) => parseFloat(value || "0");

export function rawStockColumns(): DataTableColumn<RawStockRow>[] {
  return [
    {
      id: "container",
      header: factoryProductionText("factory-production.supplierContainer"),
      className: "font-medium",
      cellProps: (row) => ({ "data-testid": `text-container-${row.id}` }),
      cell: (row) => row.containerNumber || row.supplierName || "—",
    },
    {
      id: "received",
      header: factoryProductionText("factory-production.receivedKg"),
      numeric: true,
      className: "font-mono",
      cell: (row) => formatNumber(kilograms(row.receivedKg)),
      total: (rows) => formatNumber(sumRows(rows, (row) => row.receivedKg)),
    },
    {
      id: "used",
      header: factoryProductionText("factory-production.usedKg"),
      numeric: true,
      className: "font-mono",
      cell: (row) => formatNumber(kilograms(row.usedKg)),
      total: (rows) => formatNumber(sumRows(rows, (row) => row.usedKg)),
    },
    {
      id: "remaining",
      header: factoryProductionText("factory-production.remainingKg"),
      numeric: true,
      className: "font-mono",
      cell: (row) => {
        const remaining = kilograms(row.remainingKg);
        return <Badge variant={remaining <= 0 ? "secondary" : "default"}>{formatNumber(remaining)}</Badge>;
      },
      total: (rows) => formatNumber(sumRows(rows, (row) => row.remainingKg)),
    },
    {
      id: "cost",
      header: factoryProductionText("factory-production.costKg2"),
      numeric: true,
      className: "font-mono text-muted-foreground",
      cell: (row) => formatUsd(row.costPerKg || "0", 4),
    },
  ];
}

export function batchUtilizationColumns(): DataTableColumn<FactoryMixBatch>[] {
  const total = (batch: FactoryMixBatch) => kilograms(batch.totalWeightKg);
  const used = (batch: FactoryMixBatch) => kilograms(batch.usedKg);
  return [
    {
      id: "batch",
      header: factoryProductionText("factory-production.batch2"),
      className: "font-medium",
      cellProps: (batch) => ({ "data-testid": `text-batch-name-${batch.id}` }),
      cell: (batch) => batch.name || batch.batchCode,
    },
    {
      id: "total",
      header: factoryProductionText("factory-production.totalKg2"),
      numeric: true,
      className: "font-mono",
      cell: (batch) => formatNumber(total(batch)),
      total: (rows) => formatNumber(sumRows(rows, (batch) => batch.totalWeightKg)),
    },
    {
      id: "used",
      header: factoryProductionText("factory-production.usedKg"),
      numeric: true,
      className: "font-mono",
      cell: (batch) => formatNumber(used(batch)),
      total: (rows) => formatNumber(sumRows(rows, (batch) => batch.usedKg)),
    },
    {
      id: "remaining",
      header: factoryProductionText("factory-production.remainingKg"),
      numeric: true,
      className: "font-mono",
      cell: (batch) => formatNumber(total(batch) - used(batch)),
      total: (rows) => formatNumber(sumRows(rows, (batch) => total(batch) - used(batch))),
    },
    {
      id: "utilization",
      header: factoryProductionText("factory-production.utilization"),
      headerClassName: "min-w-[150px]",
      cell: (batch) => {
        const utilization = total(batch) > 0 ? Math.min((used(batch) / total(batch)) * 100, 100) : 0;
        return (
          <div className="flex items-center gap-2">
            <Progress
              value={utilization}
              className="h-2 flex-1"
              aria-label={factoryProductionText("factory-production.utilization")}
            />
            <Badge variant="secondary" data-testid={`badge-util-${batch.id}`}>
              {utilization.toFixed(0)}%
            </Badge>
          </div>
        );
      },
    },
  ];
}

export function renderLoadingSkeleton() {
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
