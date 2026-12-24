// Extracted from ./useFactoryDispatchBatchScanState.tsx: the ride's scanned-bale list.
import { formatNumber } from "@/lib/format";
import { memo, useMemo, type Dispatch, type SetStateAction } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable, type DataTableColumnInput } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/page-state";
import { ScanLine, Trash2 } from "lucide-react";
import type { AuditScan } from "./useFactoryDispatchBatchScanStateTypes";

type ScannedBalesProps = {
  canScan: boolean;
  rideScans: AuditScan[];
  setRemoveScanId: Dispatch<SetStateAction<number | null>>;
};

function scannedBaleColumns(
  canScan: boolean,
  setRemoveScanId: ScannedBalesProps["setRemoveScanId"]
): DataTableColumnInput<AuditScan>[] {
  return [
    { id: "reference", header: "Reference", className: "font-mono text-sm", cell: (sc) => sc.baleReference },
    { id: "article", header: "Article", className: "font-mono text-sm", cell: (sc) => sc.articleCode || "—" },
    {
      id: "product",
      header: "Product",
      className: "text-muted-foreground text-sm",
      cell: (sc) => sc.productName || "—",
    },
    { id: "weight", header: "Weight (kg)", align: "end", cell: (sc) => formatNumber(sc.weightKg) },
    { id: "price", header: "Price", align: "end", cell: (sc) => formatNumber(sc.priceUsed) },
    {
      id: "amount",
      header: "Amount",
      align: "end",
      className: "font-medium",
      cell: (sc) => formatNumber(sc.amount),
    },
    canScan && {
      id: "actions",
      header: <span className="sr-only">Actions</span>,
      label: "Actions",
      phone: "actions",
      cell: (sc) => (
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
      ),
    },
  ];
}

/**
 * Memoised on the ride's scans (derived once per audit response), so typing in
 * the scan field does not re-render the list; rows mount in nearby chunks.
 */
export const FactoryDispatchBatchScannedBales = memo(function FactoryDispatchBatchScannedBales({
  canScan,
  rideScans,
  setRemoveScanId,
}: ScannedBalesProps) {
  const columns = useMemo(() => scannedBaleColumns(canScan, setRemoveScanId), [canScan, setRemoveScanId]);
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
            <DataTable
              columns={columns}
              rows={rideScans}
              rowKey={(sc) => sc.id}
              rowProps={(sc) => ({ "data-testid": `row-scan-${sc.id}` })}
              chunked
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
});
