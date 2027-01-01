// The mix batches a cost correction would change. A batch opens to show the containers behind the change.
import { ChevronDown, ChevronRight } from "lucide-react";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { Badge } from "@/components/ui/badge";
import { formatNumber, formatDate, formatUsd } from "@/lib/format";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog } from "@/i18n/catalog/factory-raw";
import { cn } from "@/lib/utils";
import { badgePct, signedUsd } from "./presentation";
import type { AffectedMixBatchRow } from "./types";

type SourceChange = AffectedMixBatchRow["sourceChanges"][number];
type Line = { batch: AffectedMixBatchRow; source?: SourceChange };

/** A column that only the batch line fills in. */
const batchOnly =
  (content: (batch: AffectedMixBatchRow) => React.ReactNode) =>
  ({ batch, source }: Line) =>
    source ? "" : content(batch);

const amountClass = (batchClass: string) => (line: Line) =>
  cn("font-mono", line.source ? "text-[11px]" : `text-xs ${batchClass}`);
const mutedClass = (line: Line) => cn("font-mono text-muted-foreground", line.source ? "text-[11px]" : "text-xs");

/** Which batch, or which container of an open batch. */
function useBatchColumns(
  expandedBatchSources: Set<number>,
  setDetailBatchId: (batchId: number) => void
): DataTableColumn<Line>[] {
  const { t } = useModuleTranslation(factoryRawCatalog);
  return [
    {
      id: "open",
      header: "",
      label: t("factory-raw.actions"),
      phone: "hidden",
      headerClassName: "w-6",
      className: "text-muted-foreground",
      cell: batchOnly((batch) =>
        expandedBatchSources.has(batch.batchId) ? (
          <ChevronDown className="h-3.5 w-3.5" />
        ) : (
          <ChevronRight className="h-3.5 w-3.5 rtl:-scale-x-100" />
        )
      ),
    },
    {
      id: "batch",
      header: t("factory-raw.batch"),
      phone: "title",
      className: (line) =>
        line.source ? "font-mono text-[11px] text-muted-foreground ps-8 sm:ps-8" : "font-mono text-xs",
      cellProps: ({ batch, source }) =>
        source
          ? {}
          : {
              onClick: (e) => {
                e.stopPropagation();
                setDetailBatchId(batch.batchId);
              },
            },
      cell: ({ batch, source }) =>
        source ? (
          <>↳ {source.containerNumber}</>
        ) : (
          <>
            <span className="hover:underline cursor-pointer">{batch.batchCode}</span>
            {batch.name ? <span className="text-muted-foreground"> — {batch.name}</span> : null}
          </>
        ),
    },
    {
      id: "date",
      header: t("factory-raw.date"),
      className: "text-xs text-muted-foreground",
      cell: batchOnly((batch) => (batch.batchDate ? formatDate(batch.batchDate) : "—")),
    },
    {
      id: "status",
      header: t("factory-raw.status"),
      cell: batchOnly((batch) => (
        <Badge
          variant="outline"
          className={
            batch.wasCompleted
              ? "text-warning-soft-foreground border-warning-soft-border bg-warning-soft"
              : "text-muted-foreground"
          }
        >
          {batch.status}
        </Badge>
      )),
    },
  ];
}

/** Its weights, and its cost before and after the correction. */
function useBatchAmountColumns(): DataTableColumn<Line>[] {
  const { t, tNode } = useModuleTranslation(factoryRawCatalog);
  return [
    {
      id: "totalKg",
      header: t("factory-raw.totalKg"),
      align: "end",
      className: mutedClass,
      cell: batchOnly((batch) => formatNumber(batch.totalWeightKg)),
    },
    {
      id: "fromSelected",
      header: t("factory-raw.fromSelectedKg"),
      align: "end",
      className: mutedClass,
      cell: ({ batch, source }) =>
        source
          ? tNode("factory-raw.kg19", { weightKg: formatNumber(source.weightKg) })
          : formatNumber(batch.weightKgFromSelectedContainers),
    },
    {
      id: "oldKg",
      header: t("factory-raw.oldKg"),
      align: "end",
      className: mutedClass,
      cell: ({ batch, source }) => formatUsd((source ? source.oldCostPerKgUsd : batch.oldCostPerKg) ?? 0, 6),
    },
    {
      id: "newKg",
      header: t("factory-raw.newKg"),
      align: "end",
      className: amountClass("font-medium"),
      cell: ({ batch, source }) => formatUsd((source ? source.newCostPerKgUsd : batch.newCostPerKg) ?? 0, 6),
    },
    {
      id: "differencePerKg",
      header: t("factory-raw.kg20"),
      align: "end",
      className: amountClass(""),
      cell: batchOnly((batch) => signedUsd(batch.costDifferencePerKg ?? 0, 6)),
    },
    {
      id: "totalDifference",
      header: t("factory-raw.total2"),
      align: "end",
      className: amountClass(""),
      cell: batchOnly((batch) => signedUsd(batch.totalCostDifference ?? 0)),
    },
    {
      id: "change",
      header: t("factory-raw.change"),
      align: "end",
      cell: batchOnly((batch) => badgePct(batch.diffPct)),
    },
    {
      id: "bales",
      header: t("factory-raw.bales"),
      align: "end",
      className: mutedClass,
      cell: batchOnly((batch) => batch.baleCount),
    },
  ];
}

export function RawStockRecalcBatchesTable({
  batches,
  expandedBatchSources,
  toggleBatchSourcesExpanded,
  setDetailBatchId,
}: {
  batches: AffectedMixBatchRow[];
  expandedBatchSources: Set<number>;
  toggleBatchSourcesExpanded: (batchId: number) => void;
  setDetailBatchId: (batchId: number) => void;
}) {
  const lines = batches.flatMap((batch): Line[] => [
    { batch },
    ...(expandedBatchSources.has(batch.batchId)
      ? (batch.sourceChanges || []).map((source) => ({ batch, source }))
      : []),
  ]);
  return (
    <DataTable
      columns={[...useBatchColumns(expandedBatchSources, setDetailBatchId), ...useBatchAmountColumns()]}
      rows={lines}
      rowKey={({ batch, source }) => (source ? `${batch.batchId}-${source.containerId}` : batch.batchId)}
      rowProps={({ batch, source }) =>
        source
          ? { className: "bg-muted/20" }
          : {
              className: "cursor-pointer hover:bg-muted/40",
              onClick: () => toggleBatchSourcesExpanded(batch.batchId),
              "data-testid": `row-affected-batch-${batch.batchId}`,
            }
      }
    />
  );
}
