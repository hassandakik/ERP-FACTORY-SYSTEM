// The containers whose cost per kg would change, with a tick per container to correct.
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { Checkbox } from "@/components/ui/checkbox";
import { formatNumber, formatUsd } from "@/lib/format";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog } from "@/i18n/catalog/factory-raw";
import { badgePct, statusBadge } from "./presentation";
import type { RecalcRow } from "./types";

const AMOUNT = { align: "end", className: "font-mono text-xs text-muted-foreground" } as const;

interface RawStockRecalcContainersTableProps {
  rows: RecalcRow[];
  allSelected: boolean;
  toggleAll: () => void;
  selected: Set<number>;
  toggleOne: (containerId: number) => void;
}

function useContainerColumns({
  allSelected,
  toggleAll,
  selected,
  toggleOne,
}: RawStockRecalcContainersTableProps): DataTableColumn<RecalcRow>[] {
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
          aria-label={t("factory-raw.selectAll")}
          checked={allSelected}
          onCheckedChange={toggleAll}
          data-testid="checkbox-select-all"
        />
      ),
      cell: (row) => (
        <Checkbox
          checked={selected.has(row.containerId)}
          onCheckedChange={() => toggleOne(row.containerId)}
          aria-label={t("factory-raw.select4", { containerNumber: String(row.containerNumber) })}
          data-testid={`checkbox-row-${row.containerId}`}
        />
      ),
    },
    {
      id: "container",
      header: t("factory-raw.container"),
      phone: "title",
      className: "font-mono text-xs",
      cell: (row) => row.containerNumber,
    },
    { id: "status", header: t("factory-raw.status"), cell: (row) => statusBadge(row.containerStatus) },
    { id: "supplier", header: t("factory-raw.supplier"), className: "text-sm", cell: (row) => row.supplierName },
    { id: "received", header: t("factory-raw.receivedKg2"), ...AMOUNT, cell: (row) => formatNumber(row.receivedKg) },
    {
      id: "remaining",
      header: t("factory-raw.remainingKg"),
      ...AMOUNT,
      cell: (row) =>
        row.fullyUsed ? (
          <span className="text-warning-soft-foreground">{t("factory-raw.fullyUsed")}</span>
        ) : (
          formatNumber(row.remainingKg)
        ),
    },
    {
      id: "current",
      header: t("factory-raw.currentKg"),
      ...AMOUNT,
      cell: (row) => formatUsd(row.old?.costPerKgUsd ?? 0, 6),
    },
    {
      id: "corrected",
      header: t("factory-raw.correctedKg"),
      align: "end",
      className: "font-mono text-xs font-medium text-foreground",
      cell: (row) => formatUsd(row.next?.costPerKgUsd ?? 0, 6),
    },
    { id: "change", header: t("factory-raw.change"), align: "end", cell: (row) => badgePct(row.diffPct) },
  ];
}

export function RawStockRecalcContainersTable(props: RawStockRecalcContainersTableProps) {
  return (
    <DataTable
      columns={useContainerColumns(props)}
      rows={props.rows}
      rowKey={(row) => row.containerId}
      rowProps={() => ({ className: "group" })}
    />
  );
}
