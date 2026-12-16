import { DataTable } from "@/components/ui/data-table";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/StatusBadge";
import { formatCount, formatQuantity } from "@/lib/formatNumber";

import { EmptyState } from "@/components/ui/page-state";
import type { MasterBaleRow } from "@shared/factoryMasterBaleContracts";
interface Props {
  rows: MasterBaleRow[];
  canManage: boolean;
  pending: boolean;
  setSelectedMaster: (row: MasterBaleRow) => void;
  startEdit: (row: MasterBaleRow) => void;
}
export function MasterBaleInventory({ rows, canManage, pending, setSelectedMaster, startEdit }: Props) {
  return (
    <DataTable
      rows={rows}
      rowKey={(row) => row.id}
      aria-label="Master bale inventory"
      emptyMessage={<EmptyState title="No master bales found." />}
      columns={[
        { id: "reference", header: "Reference", className: "font-medium", cell: (row) => <>{row.referenceNumber}</> },
        {
          id: "product",
          header: "Product",
          cell: (row) => (
            <>
              {row.productName}
              <span className="block text-xs text-muted-foreground">{row.productCode}</span>
            </>
          ),
        },
        { id: "location", header: "Location", cell: (row) => <>{row.locationName}</> },
        { id: "date", header: "Date", cell: (row) => <>{row.businessDate}</> },
        {
          id: "original",
          header: "Original kg",
          headerClassName: "text-end",
          className: "text-end tabular-nums",
          cell: (row) => <>{formatQuantity(row.originalWeightKg, 3, 3)}</>,
        },
        {
          id: "allocated",
          header: "Allocated kg",
          headerClassName: "text-end",
          className: "text-end tabular-nums",
          cell: (row) => <>{formatQuantity(row.allocatedWeightKg, 3, 3)}</>,
        },
        {
          id: "remaining",
          header: "Remaining kg",
          headerClassName: "text-end",
          className: "text-end tabular-nums font-semibold",
          cell: (row) => <>{formatQuantity(row.remainingWeightKg, 3, 3)}</>,
        },
        {
          id: "sacks",
          header: "Sacks",
          headerClassName: "text-end",
          className: "text-end tabular-nums",
          cell: (row) => <>{formatCount(row.sackCount)}</>,
        },
        {
          id: "status",
          header: "Status",
          cell: (row) => (
            <>
              {Number(row.remainingWeightKg) === 0 ? (
                <StatusBadge status="completed" label="Fully allocated" />
              ) : Number(row.allocatedWeightKg) > 0 ? (
                <StatusBadge status="in_progress" label="In progress" />
              ) : (
                <StatusBadge status="available" />
              )}
            </>
          ),
        },
        {
          id: "notes",
          header: "Notes",
          className: "max-w-56 whitespace-normal break-words",
          cell: (row) => <>{row.notes || "—"}</>,
        },
        {
          id: "actions",
          header: "Actions",
          cell: (row) => (
            <>
              <div className="flex flex-wrap gap-2">
                <Button className="min-h-11" disabled={pending} onClick={() => setSelectedMaster(row)}>
                  REF SACs
                </Button>
                {canManage && (
                  <Button variant="outline" className="min-h-11" disabled={pending} onClick={() => startEdit(row)}>
                    Edit details
                  </Button>
                )}
              </div>
            </>
          ),
        },
      ]}
    />
  );
}
