// Mix batch sources whose recorded cost does not match their container, with a tick per source to correct.
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { formatNumber } from "@/lib/format";
import { formatUsd } from "@/lib/moneyDisplay";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog } from "@/i18n/catalog/factory-raw";
import type { useRawStockOperationsPanelState } from "./useRawStockOperationsPanelState";
import type { SourceMismatchRow } from "./types";

type RawStockSourceMismatchTableProps = Pick<
  ReturnType<typeof useRawStockOperationsPanelState>,
  | "allSourceMismatchSelected"
  | "fixableSourceMismatches"
  | "manualRates"
  | "selectedZeroCostSources"
  | "setDetailBatchId"
  | "setManualRates"
  | "sourceMismatches"
  | "toggleAllSourceMismatches"
  | "toggleSourceMismatch"
>;

const AMOUNT = { align: "end", className: "font-mono text-xs text-muted-foreground" } as const;

function useMismatchColumns({
  allSourceMismatchSelected,
  fixableSourceMismatches,
  manualRates,
  selectedZeroCostSources,
  setDetailBatchId,
  setManualRates,
  toggleAllSourceMismatches,
  toggleSourceMismatch,
}: RawStockSourceMismatchTableProps): DataTableColumn<SourceMismatchRow>[] {
  const { t } = useModuleTranslation(factoryRawCatalog);
  return [
    {
      id: "select",
      header: "",
      label: t("factory-raw.selectAll"),
      phone: "actions",
      headerClassName: "w-10",
      headerMenu: (
        <Checkbox
          checked={allSourceMismatchSelected}
          onCheckedChange={toggleAllSourceMismatches}
          disabled={fixableSourceMismatches.length === 0}
          aria-label={t("factory-raw.selectAll")}
        />
      ),
      cell: (r) => (
        <Checkbox
          checked={selectedZeroCostSources.has(r.sourceId)}
          onCheckedChange={() => toggleSourceMismatch(r.sourceId)}
          disabled={!r.fixable && r.containerId != null}
          aria-label={t("factory-raw.select3", { batchCode: String(r.batchCode) })}
        />
      ),
    },
    {
      id: "batch",
      header: t("factory-raw.batch"),
      phone: "title",
      className: "font-mono text-xs cursor-pointer hover:underline",
      cellProps: (r) => ({ onClick: () => setDetailBatchId(r.batchId) }),
      cell: (r) => r.batchCode,
    },
    {
      id: "source",
      header: t("factory-raw.source"),
      className: "text-xs text-muted-foreground",
      cell: (r) => <MismatchSource row={r} />,
    },
    { id: "weight", header: t("factory-raw.weightKg"), ...AMOUNT, cell: (r) => formatNumber(r.weightKg) },
    {
      id: "current",
      header: t("factory-raw.currentKgUsd"),
      ...AMOUNT,
      cell: (r) => formatUsd(r.oldCostPerKgUsd ?? 0, 6),
    },
    {
      id: "corrected",
      header: t("factory-raw.correctedKgUsd"),
      align: "end",
      className: "font-mono text-xs font-medium",
      cell: (r) => <CorrectedCost row={r} manualRates={manualRates} setManualRates={setManualRates} />,
    },
    {
      id: "status",
      header: t("factory-raw.status"),
      className: "text-xs",
      cellProps: (r) => ({ title: r.reason }),
      cell: (r) => <MismatchStatus row={r} />,
    },
  ];
}

export function RawStockSourceMismatchTable(props: RawStockSourceMismatchTableProps) {
  return (
    <DataTable columns={useMismatchColumns(props)} rows={props.sourceMismatches ?? []} rowKey={(r) => r.sourceId} />
  );
}

/** The corrected cost, or a box for it when the source has no container to take it from. */
function CorrectedCost({
  row: r,
  manualRates,
  setManualRates,
}: Pick<RawStockSourceMismatchTableProps, "manualRates" | "setManualRates"> & { row: SourceMismatchRow }) {
  const { t } = useModuleTranslation(factoryRawCatalog);
  if (r.fixable) return (r.newCostPerKgUsd ?? 0).toFixed(6);
  if (r.containerId != null) return "—";
  return (
    <input
      type="number"
      step="0.000001"
      placeholder={t("factory-raw.enterKgUsd")}
      aria-label={t("factory-raw.enterKgUsd2", { batchCode: String(r.batchCode) })}
      className="w-28 text-end text-xs border rounded-sm px-1.5 py-0.5 bg-background"
      value={manualRates[r.sourceId] || ""}
      onChange={(e) => setManualRates((prev) => ({ ...prev, [r.sourceId]: e.target.value }))}
    />
  );
}

function MismatchStatus({ row }: { row: SourceMismatchRow }) {
  const { t } = useModuleTranslation(factoryRawCatalog);
  if (row.fixable) return <Badge variant="success">{t("factory-raw.ready")}</Badge>;
  if (row.containerId == null) return <Badge variant="warning">{t("factory-raw.needsManualRate")}</Badge>;
  return (
    <Badge variant="outline" className="text-muted-foreground">
      {t("factory-raw.unresolved")}
    </Badge>
  );
}

function MismatchSource({ row }: { row: SourceMismatchRow }) {
  const { t } = useModuleTranslation(factoryRawCatalog);
  if (row.containerNumber) return t("factory-raw.container2", { containerNumber: String(row.containerNumber) });
  return row.supplierName ? t("factory-raw.supplier2", { supplierName: String(row.supplierName) }) : "—";
}
