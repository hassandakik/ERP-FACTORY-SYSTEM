import type { DataTableColumn } from "@/components/ui/data-table";
import { useReportControlLabels } from "@/i18n/reportControlLabels";
import { DataTable } from "@/components/ui/data-table";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/StatusBadge";
import { formatCount, formatQuantity } from "@/lib/formatNumber";

import { EmptyState } from "@/components/ui/page-state";
import type { MasterBaleRow } from "@shared/factoryMasterBaleContracts";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog, factoryStockText, FactoryStockMessage } from "@/i18n/catalog/factory-stock";
interface Props {
  rows: MasterBaleRow[];
  canManage: boolean;
  pending: boolean;
  setSelectedMaster: (row: MasterBaleRow) => void;
  startEdit: (row: MasterBaleRow) => void;
}
export function MasterBaleInventory({ rows, canManage, pending, setSelectedMaster, startEdit }: Props) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  const labels = useReportControlLabels();
  return (
    <DataTable
      rows={rows}
      rowKey={(row) => row.id}
      aria-label={labels.master}
      emptyMessage={<EmptyState title={t("factory-stock.noMasterBalesFound")} />}
      columns={baleColumns({ pending, canManage, startEdit, setSelectedMaster })}
    />
  );
}
function baleColumns({
  pending,
  canManage,
  startEdit,
  setSelectedMaster,
}: Omit<Props, "rows">): DataTableColumn<MasterBaleRow>[] {
  return [
    {
      id: "reference",
      header: factoryStockText("factory-stock.reference"),
      className: "font-medium",
      cell: (row) => <>{row.referenceNumber}</>,
    },
    {
      id: "product",
      header: factoryStockText("factory-stock.product"),
      cell: (row) => (
        <>
          {row.productName}
          <span className="block text-xs text-muted-foreground">{row.productCode}</span>
        </>
      ),
    },
    { id: "location", header: factoryStockText("factory-stock.location"), cell: (row) => <>{row.locationName}</> },
    { id: "date", header: factoryStockText("factory-stock.date"), cell: (row) => <>{row.businessDate}</> },
    ...weightColumns(),
    {
      id: "status",
      header: factoryStockText("factory-stock.status"),
      cell: (row) => (
        <>
          {Number(row.remainingWeightKg) === 0 ? (
            <StatusBadge status="completed" label={factoryStockText("factory-stock.fullyAllocated")} />
          ) : Number(row.allocatedWeightKg) > 0 ? (
            <StatusBadge status="in_progress" label={factoryStockText("factory-stock.inProgress")} />
          ) : (
            <StatusBadge status="available" />
          )}
        </>
      ),
    },
    {
      id: "notes",
      header: factoryStockText("factory-stock.notes"),
      className: "max-w-56 whitespace-normal break-words",
      cell: (row) => <>{row.notes || "—"}</>,
    },
    {
      id: "actions",
      header: factoryStockText("factory-stock.actions"),
      cell: (row) => (
        <>
          <div className="flex flex-wrap gap-2">
            <Button className="min-h-11" disabled={pending} onClick={() => setSelectedMaster(row)}>
              <FactoryStockMessage k="factory-stock.refSacs2" />
            </Button>
            {canManage && (
              <Button variant="outline" className="min-h-11" disabled={pending} onClick={() => startEdit(row)}>
                <FactoryStockMessage k="factory-stock.editDetails" />
              </Button>
            )}
          </div>
        </>
      ),
    },
  ];
}
function weightColumns(): DataTableColumn<MasterBaleRow>[] {
  return [
    {
      id: "original",
      header: factoryStockText("factory-stock.originalKg"),
      headerClassName: "text-end",
      className: "text-end tabular-nums",
      cell: (row) => <>{formatQuantity(row.originalWeightKg, 3, 3)}</>,
    },
    {
      id: "allocated",
      header: factoryStockText("factory-stock.allocatedKg"),
      headerClassName: "text-end",
      className: "text-end tabular-nums",
      cell: (row) => <>{formatQuantity(row.allocatedWeightKg, 3, 3)}</>,
    },
    {
      id: "remaining",
      header: factoryStockText("factory-stock.remainingKg"),
      headerClassName: "text-end",
      className: "text-end tabular-nums font-semibold",
      cell: (row) => <>{formatQuantity(row.remainingWeightKg, 3, 3)}</>,
    },
    {
      id: "sacks",
      header: factoryStockText("factory-stock.sacks"),
      headerClassName: "text-end",
      className: "text-end tabular-nums",
      cell: (row) => <>{formatCount(row.sackCount)}</>,
    },
  ];
}
