// Extracted from ./InventoryRepair.tsx
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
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
            <div className="overflow-auto">
              <Table mobileLayout="cards">
                <TableHeader className="sticky top-0 z-30 bg-background">
                  <TableRow>
                    <TableHead>Location</TableHead>
                    <TableHead>Stock Item</TableHead>
                    <TableHead>Code</TableHead>
                    <TableHead className="text-right">Current Qty</TableHead>
                    <TableHead className="text-right">Expected Qty</TableHead>
                    <TableHead className="text-right">Qty Diff</TableHead>
                    <TableHead className="text-right">Current Value</TableHead>
                    <TableHead className="text-right">Expected Value</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {result.discrepancies.map((d, i) => (
                    <TableRow key={`${d.locationId}-${d.stockItemId}`} data-testid={`row-discrepancy-${i}`}>
                      <TableCell data-testid={`text-location-${i}`}>{d.locationName}</TableCell>
                      <TableCell data-testid={`text-item-${i}`}>{d.stockItemName}</TableCell>
                      <TableCell data-testid={`text-code-${i}`}>{d.stockItemCode}</TableCell>
                      <TableCell className="text-right" data-testid={`text-current-qty-${i}`}>
                        {d.currentQty.toFixed(3)}
                      </TableCell>
                      <TableCell className="text-right" data-testid={`text-expected-qty-${i}`}>
                        {d.expectedQty.toFixed(3)}
                      </TableCell>
                      <TableCell className="text-right" data-testid={`text-difference-${i}`}>
                        <span
                          className={
                            d.difference > 0 ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400"
                          }
                        >
                          {d.difference > 0 ? "+" : ""}
                          {d.difference.toFixed(3)}
                        </span>
                      </TableCell>
                      <TableCell className="text-right" data-testid={`text-current-value-${i}`}>
                        {d.currentValue.toFixed(2)}
                      </TableCell>
                      <TableCell className="text-right" data-testid={`text-expected-value-${i}`}>
                        {d.expectedValue.toFixed(2)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      )}

      {result.discrepancies.length === 0 && (
        <Card>
          <CardContent className="py-8 text-center">
            <CheckCircle className="mx-auto h-12 w-12 text-green-500 mb-3" />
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
