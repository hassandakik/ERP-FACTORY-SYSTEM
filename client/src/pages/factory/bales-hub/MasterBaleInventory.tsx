import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/StatusBadge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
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
    <Table mobileLayout="cards" data-mobile-card-density="compact" scrollLabel="Master bale inventory">
      <TableHeader>
        <TableRow>
          <TableHead>Reference</TableHead>
          <TableHead>Product</TableHead>
          <TableHead>Location</TableHead>
          <TableHead>Date</TableHead>
          <TableHead className="text-end">Original kg</TableHead>
          <TableHead className="text-end">Allocated kg</TableHead>
          <TableHead className="text-end">Remaining kg</TableHead>
          <TableHead className="text-end">Sacks</TableHead>
          <TableHead>Status</TableHead>
          <TableHead>Notes</TableHead>
          <TableHead>Actions</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.id}>
            <TableCell className="font-medium">{row.referenceNumber}</TableCell>
            <TableCell>
              {row.productName}
              <span className="block text-xs text-muted-foreground">{row.productCode}</span>
            </TableCell>
            <TableCell>{row.locationName}</TableCell>
            <TableCell>{row.businessDate}</TableCell>
            <TableCell className="text-end tabular-nums">{formatQuantity(row.originalWeightKg, 3, 3)}</TableCell>
            <TableCell className="text-end tabular-nums">{formatQuantity(row.allocatedWeightKg, 3, 3)}</TableCell>
            <TableCell className="text-end tabular-nums font-semibold">
              {formatQuantity(row.remainingWeightKg, 3, 3)}
            </TableCell>
            <TableCell className="text-end tabular-nums">{formatCount(row.sackCount)}</TableCell>
            <TableCell>
              {Number(row.remainingWeightKg) === 0 ? (
                <StatusBadge status="completed" label="Fully allocated" />
              ) : Number(row.allocatedWeightKg) > 0 ? (
                <StatusBadge status="in_progress" label="In progress" />
              ) : (
                <StatusBadge status="available" />
              )}
            </TableCell>
            <TableCell className="max-w-56 whitespace-normal break-words">{row.notes || "—"}</TableCell>
            <TableCell>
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
            </TableCell>
          </TableRow>
        ))}
        {rows.length === 0 && (
          <TableRow>
            <TableCell colSpan={11}>
              <EmptyState title="No master bales found." />
            </TableCell>
          </TableRow>
        )}
      </TableBody>
    </Table>
  );
}
