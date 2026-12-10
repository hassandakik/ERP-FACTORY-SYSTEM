// Extracted from ./useFactoryDispatchBatchScanState.tsx: the ride's scanned-bale list.
import { memo, type Dispatch, type SetStateAction } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/ui/page-state";
import { DirectoryChunks } from "@/components/DirectoryChunks";
import { ScanLine, Trash2 } from "lucide-react";
import { ActionsTableHead } from "./shared/ActionsTableHead";
import { fmt } from "./factorydispatchbatchdetail/utils";
import type { AuditScan } from "./dispatch-batch-scan/useFactoryDispatchBatchScanStateTypes";

type ScannedBalesProps = {
  canScan: boolean;
  rideScans: AuditScan[];
  setRemoveScanId: Dispatch<SetStateAction<number | null>>;
};

/**
 * Memoised on the ride's scans (derived once per audit response), so typing in
 * the scan field does not re-render the list; rows mount in nearby chunks.
 */
export const FactoryDispatchBatchScannedBales = memo(function FactoryDispatchBatchScannedBales({
  canScan,
  rideScans,
  setRemoveScanId,
}: ScannedBalesProps) {
  return (
    <div className="flex-1 min-w-0 overflow-auto px-3 pb-3 sm:px-4 sm:pb-4">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">Scanned Bales ({rideScans.length})</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {rideScans.length === 0 ? (
            <EmptyState
              icon={ScanLine}
              title="No bales scanned yet"
              description={canScan ? "Scan a barcode above to get started" : undefined}
              className="border-0"
            />
          ) : (
            <Table mobileLayout="cards">
              <TableHeader>
                <TableRow>
                  <TableHead>Reference</TableHead>
                  <TableHead>Article</TableHead>
                  <TableHead>Product</TableHead>
                  <TableHead className="text-right">Weight (kg)</TableHead>
                  <TableHead className="text-right">Price</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  {canScan && <ActionsTableHead />}
                </TableRow>
              </TableHeader>
              <DirectoryChunks
                table
                columns={canScan ? 7 : 6}
                count={rideScans.length}
                render={(start, end) =>
                  rideScans
                    .slice(start, end)
                    .map((sc) => (
                      <ScannedBaleRow key={sc.id} sc={sc} canScan={canScan} setRemoveScanId={setRemoveScanId} />
                    ))
                }
              />
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
});

function ScannedBaleRow({
  sc,
  canScan,
  setRemoveScanId,
}: { sc: AuditScan } & Pick<ScannedBalesProps, "canScan" | "setRemoveScanId">) {
  return (
    <TableRow data-testid={`row-scan-${sc.id}`}>
      <TableCell className="font-mono text-sm">{sc.baleReference}</TableCell>
      <TableCell className="font-mono text-sm">{sc.articleCode || "—"}</TableCell>
      <TableCell className="text-muted-foreground text-sm">{sc.productName || "—"}</TableCell>
      <TableCell className="text-right">{fmt(sc.weightKg)}</TableCell>
      <TableCell className="text-right">{fmt(sc.priceUsed)}</TableCell>
      <TableCell className="text-right font-medium">{fmt(sc.amount)}</TableCell>
      {canScan && (
        <TableCell>
          <Button
            size="icon"
            variant="ghost"
            className="text-muted-foreground"
            onClick={() => setRemoveScanId(sc.id)}
            data-testid={`button-remove-scan-${sc.id}`}
            aria-label="Remove"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </Button>
        </TableCell>
      )}
    </TableRow>
  );
}
