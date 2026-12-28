// Extracted from ./InventoryRepair.tsx
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { Badge } from "@/components/ui/badge";
import { CheckCircle } from "lucide-react";
import {
  StockReportColumnControls,
  withReportHeaderMenus,
  useStockReportColumnMenus,
  type StockReportColumn,
} from "../stock-ledger/stockReportColumnMenus";
import { useErpCostFields } from "@/hooks/useErpCostFields";
import type { ApiErrorBody } from "@shared/i18n/serverMessages";
import { areErpExportCostsHidden } from "@shared/erpPageGrantInput";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { inventoryRepairCatalog, inventoryRepairText } from "@/i18n/catalog/inventory-repair";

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
    get header() {
      return inventoryRepairText("inventory-repair.location");
    },
    phone: "title",
    cellProps: (_d, i) => ({ "data-testid": `text-location-${i}` }),
    cell: (d) => d.locationName,
  },
  {
    id: "item",
    get header() {
      return inventoryRepairText("inventory-repair.stockItem");
    },
    cellProps: (_d, i) => ({ "data-testid": `text-item-${i}` }),
    cell: (d) => d.stockItemName,
  },
  {
    id: "code",
    get header() {
      return inventoryRepairText("inventory-repair.code");
    },
    cellProps: (_d, i) => ({ "data-testid": `text-code-${i}` }),
    cell: (d) => d.stockItemCode,
  },
  {
    id: "currentQty",
    get header() {
      return inventoryRepairText("inventory-repair.currentQty");
    },
    numeric: true,
    cellProps: (_d, i) => ({ "data-testid": `text-current-qty-${i}` }),
    cell: (d) => d.currentQty.toFixed(3),
  },
  {
    id: "expectedQty",
    get header() {
      return inventoryRepairText("inventory-repair.expectedQty");
    },
    numeric: true,
    cellProps: (_d, i) => ({ "data-testid": `text-expected-qty-${i}` }),
    cell: (d) => d.expectedQty.toFixed(3),
  },
  {
    id: "difference",
    get header() {
      return inventoryRepairText("inventory-repair.qtyDiff");
    },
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
    get header() {
      return inventoryRepairText("inventory-repair.currentValue2");
    },
    numeric: true,
    cellProps: (_d, i) => ({ "data-testid": `text-current-value-${i}` }),
    cell: (d) => d.currentValue.toFixed(2),
  },
  {
    id: "expectedValue",
    get header() {
      return inventoryRepairText("inventory-repair.expectedValue");
    },
    numeric: true,
    cellProps: (_d, i) => ({ "data-testid": `text-expected-value-${i}` }),
    cell: (d) => d.expectedValue.toFixed(2),
  },
];

/** Checked, differing and corrected record counts. */
function InventoryRepairTotals({ result }: { result: RebuildResult }) {
  const { t } = useModuleTranslation(inventoryRepairCatalog);
  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
      <div>
        <p className="text-sm text-muted-foreground" data-testid="text-label-total-records">
          {t("inventory-repair.totalRecordsChecked")}
        </p>
        <p className="text-2xl font-bold" data-testid="text-total-records">
          {result.totalInventoryRecords}
        </p>
      </div>
      <div>
        <p className="text-sm text-muted-foreground" data-testid="text-label-discrepancies">
          {t("inventory-repair.discrepanciesFound")}
        </p>
        <p className="text-2xl font-bold" data-testid="text-discrepancies-count">
          {result.discrepanciesFound}
        </p>
      </div>
      <div>
        <p className="text-sm text-muted-foreground" data-testid="text-label-stale-flags">
          {t("inventory-repair.staleTransferFlags")}
        </p>
        <p className="text-2xl font-bold" data-testid="text-stale-flags">
          {result.staleFlagsFound}
        </p>
      </div>
      <div>
        <p className="text-sm text-muted-foreground" data-testid="text-label-fixes">
          {t("inventory-repair.fixesApplied")}
        </p>
        <p className="text-2xl font-bold" data-testid="text-fixes-applied">
          {result.fixesApplied}
        </p>
      </div>
    </div>
  );
}

export function InventoryRepairSummaryCard({
  result,
  mode,
}: {
  result: RebuildResult;
  mode: "idle" | "preview" | "applied";
}) {
  const { t, tNode } = useModuleTranslation(inventoryRepairCatalog);
  const costFields = useErpCostFields();
  const appliedComplete =
    mode === "applied" && result.success && !result.dryRun && result.discrepancies.length === result.discrepanciesFound;
  const definitions: StockReportColumn<Discrepancy>[] = [
    { id: "location", label: t("inventory-repair.location"), kind: "text", value: (r) => r.locationName },
    { id: "item", label: t("inventory-repair.stockItem"), kind: "text", value: (r) => r.stockItemName },
    { id: "code", label: t("inventory-repair.code"), kind: "text", value: (r) => r.stockItemCode },
    { id: "currentQty", label: t("inventory-repair.currentQty"), kind: "number", value: (r) => r.currentQty },
    { id: "expectedQty", label: t("inventory-repair.expectedQty"), kind: "number", value: (r) => r.expectedQty },
    { id: "difference", label: t("inventory-repair.qtyDiff"), kind: "number", value: (r) => r.difference },
    ...(costFields !== undefined && !areErpExportCostsHidden(costFields, "stock_rates")
      ? [
          {
            id: "currentValue",
            label: t("inventory-repair.currentValue2"),
            kind: "number" as const,
            value: (r: Discrepancy) => r.currentValue,
          },
          {
            id: "expectedValue",
            label: t("inventory-repair.expectedValue"),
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
          <CardTitle>{t("inventory-repair.summary")}</CardTitle>
        </CardHeader>
        <CardContent>
          <InventoryRepairTotals result={result} />

          {mode === "applied" && result.fixesApplied > 0 && (
            <Alert className="mt-4">
              <CheckCircle className="h-4 w-4" />
              <AlertDescription>
                {tNode("inventory-repair.successfullyAppliedInventoryCo", {
                  fixesApplied: result.fixesApplied,
                  staleFlagsFixed: result.staleFlagsFixed,
                })}
              </AlertDescription>
            </Alert>
          )}
        </CardContent>
      </Card>

      {result.discrepancies.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>
              {mode === "applied" ? t("inventory-repair.correctionsMade") : t("inventory-repair.discrepancies")}
              <Badge variant="secondary" className="ms-2">
                {result.discrepancies.length}
              </Badge>
            </CardTitle>
          </CardHeader>
          <CardContent>
            {appliedComplete && (
              <StockReportColumnControls
                menus={menus}
                phoneBreakpoint="sm"
                note={t("inventory-repair.displayOnlyRepairTotals")}
              />
            )}
            <DataTable
              emptyMessage={appliedComplete ? t("inventory-repair.noCorrectionsMatchThese") : ""}
              rows={appliedComplete ? menus.filteredRows : result.discrepancies}
              rowKey={(d) => `${d.locationId}-${d.stockItemId}`}
              rowProps={(_d, i) => ({ "data-testid": `row-discrepancy-${i}` })}
              columns={withReportHeaderMenus(DISCREPANCY_COLUMNS, menus, {}, appliedComplete)}
            />
          </CardContent>
        </Card>
      )}

      {result.discrepancies.length === 0 && (
        <Card>
          <CardContent className="py-8 text-center">
            <CheckCircle className="mx-auto h-12 w-12 text-success-soft-foreground mb-3" />
            <p className="text-lg font-medium" data-testid="text-no-discrepancies">
              {t("inventory-repair.noDiscrepanciesFound")}
            </p>
            <p className="text-muted-foreground mt-1">{t("inventory-repair.inventoryQuantitiesMatchExpect")}</p>
          </CardContent>
        </Card>
      )}
    </>
  );
}
