// Extracted from ./FactoryDispatchBatchDetail.tsx to keep that module under the source-size cap.
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fmt } from "./factorydispatchbatchdetail/utils";
import { EmptyState } from "@/components/ui/page-state";
import {
  FactoryDispatchBatchDetailDialogSectionSection1,
  useFactoryDispatchBatchDetailState,
} from "./FactoryDispatchBatchDetailDialogSectionSection1";
export { useFactoryDispatchBatchDetailState } from "./FactoryDispatchBatchDetailDialogSectionSection1";
import { FactoryDispatchBatchDetailDialogSection2Section1 } from "./FactoryDispatchBatchDetailDialogSection2Section1";

export function FactoryDispatchBatchDetailSection({
  auditScans,
}: Pick<ReturnType<typeof useFactoryDispatchBatchDetailState>, "auditScans">) {
  return (
    <div className="mt-3 border-t pt-3">
      {auditScans.length === 0 ? (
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
                <TableHead className="text-xs text-right">Weight (kg)</TableHead>
                <TableHead className="text-xs text-right">Amount</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {auditScans
                .filter((s) => !s.removedAt)
                .map((s) => (
                  <TableRow key={s.id} data-testid={`row-scan-${s.id}`}>
                    <TableCell className="text-xs font-mono">#{s.rideNumber}</TableCell>
                    <TableCell className="text-xs font-mono font-medium">{s.baleReference}</TableCell>
                    <TableCell className="text-xs">{s.articleCode || "—"}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">{s.productName || "—"}</TableCell>
                    <TableCell className="text-xs text-right font-mono">{fmt(s.weightKg, 3)}</TableCell>
                    <TableCell className="text-xs text-right font-mono">{fmt(s.amount)}</TableCell>
                  </TableRow>
                ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}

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
    <FactoryDispatchBatchDetailDialogSectionSection1
      addRideOpen={addRideOpen}
      setAddRideOpen={setAddRideOpen}
      rideForm={rideForm}
      setRideForm={setRideForm}
      addRideMutation={addRideMutation}
    />
  );
}

export function FactoryDispatchBatchDetailDialogSection2({
  reopenReason,
  reopenRideId,
  reopenRideMutation,
  setReopenReason,
  setReopenRideId,
}: Pick<
  ReturnType<typeof useFactoryDispatchBatchDetailState>,
  "reopenReason" | "reopenRideId" | "reopenRideMutation" | "setReopenReason" | "setReopenRideId"
>) {
  return (
    <FactoryDispatchBatchDetailDialogSection2Section1
      reopenRideId={reopenRideId}
      setReopenRideId={setReopenRideId}
      setReopenReason={setReopenReason}
      reopenReason={reopenReason}
      reopenRideMutation={reopenRideMutation}
    />
  );
}
