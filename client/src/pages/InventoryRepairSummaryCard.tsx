// Extracted from ./InventoryRepair.tsx
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { DataTable } from "@/components/ui/data-table";
import { Badge } from "@/components/ui/badge";
import { CheckCircle } from "lucide-react";

interface Discrepancy {
  locationId: number;
  stockItemId: number;
  locationName: string;
  stockItemName: string;
  stockItemCode: string;
  currentQty: number;
  expectedQty: number;
  difference: number;
  currentValue: number;
  expectedValue: number;
}

export interface RebuildResult {
  success: boolean;
  dryRun: boolean;
  staleFlagsFound: number;
  staleFlagsFixed: number;
  totalInventoryRecords: number;
  discrepanciesFound: number;
  fixesApplied: number;
  discrepancies: Discrepancy[];
  warnings: string[];
}

export function InventoryRepairSummaryCard({
  result,
  mode,
}: {
  result: RebuildResult;
  mode: "idle" | "preview" | "applied";
}) {
  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Summary</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div>
              <p className="text-sm text-muted-foreground" data-testid="text-label-total-records">
                Total Records Checked
              </p>
              <p className="text-2xl font-bold" data-testid="text-total-records">
                {result.totalInventoryRecords}
              </p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground" data-testid="text-label-discrepancies">
                Discrepancies Found
              </p>
              <p className="text-2xl font-bold" data-testid="text-discrepancies-count">
                {result.discrepanciesFound}
              </p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground" data-testid="text-label-stale-flags">
                Stale Transfer Flags
              </p>
              <p className="text-2xl font-bold" data-testid="text-stale-flags">
                {result.staleFlagsFound}
              </p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground" data-testid="text-label-fixes">
                Fixes Applied
              </p>
              <p className="text-2xl font-bold" data-testid="text-fixes-applied">
                {result.fixesApplied}
              </p>
            </div>
          </div>

          {mode === "applied" && result.fixesApplied > 0 && (
            <Alert className="mt-4">
              <CheckCircle className="h-4 w-4" />
              <AlertDescription>
                Successfully applied {result.fixesApplied} inventory corrections and fixed {result.staleFlagsFixed}{" "}
                stale transfer flags.
              </AlertDescription>
            </Alert>
          )}
        </CardContent>
      </Card>

      {result.discrepancies.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>
              {mode === "applied" ? "Corrections Made" : "Discrepancies"}
              <Badge variant="secondary" className="ml-2">
                {result.discrepancies.length}
              </Badge>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <DataTable
              emptyMessage=""
              rows={result.discrepancies}
              rowKey={(d) => `${d.locationId}-${d.stockItemId}`}
              rowProps={(_d, i) => ({ "data-testid": `row-discrepancy-${i}` })}
              columns={[
                {
                  id: "location",
                  header: "Location",
                  phone: "title",
                  cellProps: (_d, i) => ({ "data-testid": `text-location-${i}` }),
                  cell: (d) => d.locationName,
                },
                {
                  id: "item",
                  header: "Stock Item",
                  cellProps: (_d, i) => ({ "data-testid": `text-item-${i}` }),
                  cell: (d) => d.stockItemName,
                },
                {
                  id: "code",
                  header: "Code",
                  cellProps: (_d, i) => ({ "data-testid": `text-code-${i}` }),
                  cell: (d) => d.stockItemCode,
                },
                {
                  id: "currentQty",
                  header: "Current Qty",
                  numeric: true,
                  cellProps: (_d, i) => ({ "data-testid": `text-current-qty-${i}` }),
                  cell: (d) => d.currentQty.toFixed(3),
                },
                {
                  id: "expectedQty",
                  header: "Expected Qty",
                  numeric: true,
                  cellProps: (_d, i) => ({ "data-testid": `text-expected-qty-${i}` }),
                  cell: (d) => d.expectedQty.toFixed(3),
                },
                {
                  id: "difference",
                  header: "Qty Diff",
                  numeric: true,
                  cellProps: (_d, i) => ({ "data-testid": `text-difference-${i}` }),
                  cell: (d) => (
                    <span
                      className={
                        d.difference > 0 ? "text-success-soft-foreground" : "text-destructive-soft-foreground"
                      }
                    >
                      {d.difference > 0 ? "+" : ""}
                      {d.difference.toFixed(3)}
                    </span>
                  ),
                },
                {
                  id: "currentValue",
                  header: "Current Value",
                  numeric: true,
                  cellProps: (_d, i) => ({ "data-testid": `text-current-value-${i}` }),
                  cell: (d) => d.currentValue.toFixed(2),
                },
                {
                  id: "expectedValue",
                  header: "Expected Value",
                  numeric: true,
                  cellProps: (_d, i) => ({ "data-testid": `text-expected-value-${i}` }),
                  cell: (d) => d.expectedValue.toFixed(2),
                },
              ]}
            />
          </CardContent>
        </Card>
      )}

      {result.discrepancies.length === 0 && (
        <Card>
          <CardContent className="py-8 text-center">
            <CheckCircle className="mx-auto h-12 w-12 text-success-soft-foreground mb-3" />
            <p className="text-lg font-medium" data-testid="text-no-discrepancies">
              No discrepancies found
            </p>
            <p className="text-muted-foreground mt-1">
              Inventory quantities match expected values from all voucher-backed operations.
            </p>
          </CardContent>
        </Card>
      )}
    </>
  );
}
