// Extracted from ./InventoryRepair.tsx
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { Badge } from "@/components/ui/badge";
import { CheckCircle } from "lucide-react";
import {
  StockReportColumnControls,
  useStockReportColumnMenus,
  type StockReportColumn,
} from "../stock-ledger/stockReportColumnMenus";
import { useErpCostFields } from "@/hooks/useErpCostFields";
import type { ApiErrorBody } from "@shared/i18n/serverMessages";
import { areErpExportCostsHidden } from "@shared/erpPageGrantInput";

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
  /** Present when some balances were left unrepaired. */
  failure?: ApiErrorBody;
  discrepancies: Discrepancy[];
  warnings: string[];
}

const DISCREPANCY_COLUMNS: DataTableColumn<Discrepancy>[] = [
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
      <span className={d.difference > 0 ? "text-success-soft-foreground" : "text-destructive-soft-foreground"}>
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
];

export function InventoryRepairSummaryCard({
  result,
  mode,
}: {
  result: RebuildResult;
  mode: "idle" | "preview" | "applied";
}) {
  const costFields = useErpCostFields();
  const appliedComplete =
    mode === "applied" && result.success && !result.dryRun && result.discrepancies.length === result.discrepanciesFound;
  const definitions: StockReportColumn<Discrepancy>[] = [
    { id: "location", label: "Location", kind: "text", value: (r) => r.locationName },
    { id: "item", label: "Stock Item", kind: "text", value: (r) => r.stockItemName },
    { id: "code", label: "Code", kind: "text", value: (r) => r.stockItemCode },
    { id: "currentQty", label: "Current Qty", kind: "number", value: (r) => r.currentQty },
    { id: "expectedQty", label: "Expected Qty", kind: "number", value: (r) => r.expectedQty },
    { id: "difference", label: "Qty Diff", kind: "number", value: (r) => r.difference },
    ...(costFields !== undefined && !areErpExportCostsHidden(costFields, "stock_rates")
      ? [
          {
            id: "currentValue",
            label: "Current Value",
            kind: "number" as const,
            value: (r: Discrepancy) => r.currentValue,
          },
          {
            id: "expectedValue",
            label: "Expected Value",
            kind: "number" as const,
            value: (r: Discrepancy) => r.expectedValue,
          },
        ]
      : []),
  ];
  const menus = useStockReportColumnMenus(
    appliedComplete ? result.discrepancies : [],
    definitions,
    JSON.stringify([mode, result.totalInventoryRecords, result.discrepanciesFound, result.fixesApplied]),
    "applied-inventory-repair"
  );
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
              <Badge variant="secondary" className="ms-2">
                {result.discrepancies.length}
              </Badge>
            </CardTitle>
          </CardHeader>
          <CardContent>
            {appliedComplete && (
              <StockReportColumnControls
                menus={menus}
                allSurfaces
                note="Display only. Repair totals and any subsequent repair operation are unchanged."
              />
            )}
            <DataTable
              emptyMessage={appliedComplete ? "No corrections match these filters." : ""}
              rows={appliedComplete ? menus.filteredRows : result.discrepancies}
              rowKey={(d) => `${d.locationId}-${d.stockItemId}`}
              rowProps={(_d, i) => ({ "data-testid": `row-discrepancy-${i}` })}
              columns={DISCREPANCY_COLUMNS}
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
