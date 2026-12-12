// Extracted from ./FactoryDispatchBatchDetail.tsx to keep that module under the source-size cap.
import { memo, useMemo } from "react";
import { Table, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DirectoryChunks } from "@/components/DirectoryChunks";
import { fmt } from "./utils";
import { EmptyState } from "@/components/ui/page-state";
import { useCompany } from "@/contexts/CompanyContext";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import type { AuditScan } from "./types";
import {
  FactoryDispatchAddRideDialog,
  useFactoryDispatchBatchDetailState,
} from "./FactoryDispatchBatchDetailStateAndAddRideDialog";
export { useFactoryDispatchBatchDetailState } from "./FactoryDispatchBatchDetailStateAndAddRideDialog";
import { FactoryDispatchReopenRideDialog } from "./FactoryDispatchReopenRideDialog";

const scanColumns = defineLoadedTableColumns(
  ["ride", "reference", "article", "product", "weight"] as const,
  { ride: "Ride #", reference: "Reference", article: "Article", product: "Product", weight: "Weight (kg)" },
  { ride: "number", reference: "text", article: "text", product: "text", weight: "number" },
  {
    ride: (row: AuditScan) => String(row.rideNumber), reference: (row: AuditScan) => row.baleReference || null,
    article: (row: AuditScan) => row.articleCode || null, product: (row: AuditScan) => row.productName || null,
    weight: (row: AuditScan) => row.weightKg != null && Number.isFinite(Number(row.weightKg)) ? String(Number(row.weightKg)) : null,
  }
);

/**
 * Memoised on the audit response, so typing in the page's dialogs (Add Truck
 * Ride, Reopen, invoice date) does not re-render every scan; rows mount in
 * nearby chunks.
 */
export const FactoryDispatchBatchDetailSection = memo(function FactoryDispatchBatchDetailSection({
  auditScans,
  batchId,
}: Pick<ReturnType<typeof useFactoryDispatchBatchDetailState>, "auditScans" | "batchId">) {
  const { selectedCompany } = useCompany();
  const liveScans = useMemo(() => auditScans.filter((s) => !s.removedAt), [auditScans]);
  const rules = useToolbarColumnRules(liveScans, scanColumns, JSON.stringify([selectedCompany?.id, selectedCompany?.role, batchId]), "dispatch-batch-audit", "Scanned bale column filters");
  return (
    <div className="mt-3 border-t pt-3">
      {rules.controls}
      {rules.noMatches && <p className="py-3 text-center text-sm text-muted-foreground">No scans match the column filters.</p>}
      {liveScans.length === 0 ? (
        <EmptyState title="No active bale scans found." />
      ) : (
        <div className="overflow-x-auto">
          <Table mobileLayout="cards">
            <TableHeader>
              <TableRow>
                <TableHead className="text-xs">Ride #</TableHead>
                <TableHead className="text-xs">Reference</TableHead>
                <TableHead className="text-xs">Article</TableHead>
                <TableHead className="text-xs">Product</TableHead>
                <TableHead className="text-xs text-end">Weight (kg)</TableHead>
                <TableHead className="text-xs text-end">Amount</TableHead>
              </TableRow>
            </TableHeader>
            <DirectoryChunks
              table
              columns={6}
              count={rules.filteredRows.length}
              render={(start, end) =>
                rules.filteredRows.slice(start, end).map((s) => (
                  <TableRow key={s.id} data-testid={`row-scan-${s.id}`}>
                    <TableCell className="text-xs font-mono">#{s.rideNumber}</TableCell>
                    <TableCell className="text-xs font-mono font-medium">{s.baleReference}</TableCell>
                    <TableCell className="text-xs">{s.articleCode || "—"}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">{s.productName || "—"}</TableCell>
                    <TableCell className="text-xs text-end font-mono">{fmt(s.weightKg, 3)}</TableCell>
                    <TableCell className="text-xs text-end font-mono">{fmt(s.amount)}</TableCell>
                  </TableRow>
                ))
              }
            />
          </Table>
        </div>
      )}
    </div>
  );
});

export function FactoryDispatchBatchDetailDialogSection({
  addRideMutation,
  addRideOpen,
  rideForm,
  setAddRideOpen,
  setRideForm,
}: Pick<
  ReturnType<typeof useFactoryDispatchBatchDetailState>,
  "addRideMutation" | "addRideOpen" | "rideForm" | "setAddRideOpen" | "setRideForm"
>) {
  return (
    <FactoryDispatchAddRideDialog
      addRideOpen={addRideOpen}
      setAddRideOpen={setAddRideOpen}
      rideForm={rideForm}
      setRideForm={setRideForm}
      addRideMutation={addRideMutation}
    />
  );
}

export function FactoryDispatchBatchDetailReopenDialog({
  reopenRideId,
  reopenRideMutation,
  setReopenRideId,
}: Pick<
  ReturnType<typeof useFactoryDispatchBatchDetailState>,
  "reopenRideId" | "reopenRideMutation" | "setReopenRideId"
>) {
  return (
    <FactoryDispatchReopenRideDialog
      reopenRideId={reopenRideId}
      setReopenRideId={setReopenRideId}
      reopenRideMutation={reopenRideMutation}
    />
  );
}
