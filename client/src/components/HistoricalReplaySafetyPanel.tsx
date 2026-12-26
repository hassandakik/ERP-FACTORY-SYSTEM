import { DataTable } from "@/components/ui/data-table";
import { Input } from "@/components/ui/input";
import { AlertTriangle, CheckCircle2, RefreshCw, ShieldAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { confirmAction } from "@/components/ConfirmHost";
import { formatUsd } from "@/lib/moneyDisplay";
import { type FinancialImpact, useHistoricalReplayPreview } from "./useHistoricalReplayPreview";
import { HistoricalReplayGateGrid } from "./HistoricalReplayGateGrid";
import { formatNumber } from "@/lib/format/numbers";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { inventoryRepairCatalog, inventoryRepairText } from "@/i18n/catalog/inventory-repair";

function money(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return inventoryRepairText("inventory-repair.unavailable");
  const sign = value < 0 ? "-" : "";
  return `${sign}${formatUsd(Math.abs(value), 2)}`;
}

function number(value: number): string {
  return formatNumber(value, { minimumFractionDigits: 3, maximumFractionDigits: 3 });
}

export function HistoricalReplaySafetyPanel() {
  const { t, tNode } = useModuleTranslation(inventoryRepairCatalog);
  const { basisEvidenceByAdjustment, setBasisEvidenceByAdjustment, previewQuery, classifyMutation } =
    useHistoricalReplayPreview();

  if (previewQuery.isLoading) {
    return (
      <div className="mb-4 rounded-lg border bg-card p-4 text-sm text-muted-foreground">
        {t("inventory-repair.computingProtected")}
      </div>
    );
  }

  if (previewQuery.isError) {
    return (
      <div className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-destructive-soft-border bg-destructive-soft p-4">
        <div>
          <div className="font-medium text-destructive-soft-foreground">{t("inventory-repair.historicalReplay")}</div>
          <div className="text-xs text-red-700/80 dark:text-red-400/80">
            {(previewQuery.error as Error)?.message || t("inventory-repair.previewCouldNot")}
          </div>
        </div>
        <Button size="sm" variant="outline" onClick={voidAsync(() => previewQuery.refetch())}>
          <RefreshCw className="me-2 h-3.5 w-3.5" /> {t("inventory-repair.retry")}
        </Button>
      </div>
    );
  }

  const preview = previewQuery.data;
  const impact = preview?.financialImpact;
  if (!impact) {
    return (
      <div className="mb-4 rounded-lg border border-warning-soft-border bg-warning-soft p-4 text-sm text-warning-soft-foreground">
        {t("inventory-repair.financialImpactNot")}
      </div>
    );
  }

  const gateEntries: Array<[string, number | boolean]> = [
    [t("inventory-repair.unresolvedInventoryOwners"), impact.safetyGateDetails.unresolvedInventorySupplierSources],
    [t("inventory-repair.unclassifiedValuedAdditions"), impact.safetyGateDetails.unclassifiedValuedAdjustments],
    [t("inventory-repair.unresolvedFx"), impact.safetyGateDetails.unresolvedFx],
    [t("inventory-repair.missingDates"), impact.safetyGateDetails.missingDates],
    [t("inventory-repair.quantityMismatches"), impact.safetyGateDetails.quantityTimelineMismatches],
    [t("inventory-repair.ambiguousOrdering"), impact.safetyGateDetails.ambiguousEventOrdering],
    [t("inventory-repair.incompleteMixedBatchScopes"), impact.safetyGateDetails.incompleteMixedBatchSupplierScopes],
    [t("inventory-repair.missingSupplierTimelines"), impact.safetyGateDetails.missingSupplierTimelines],
    [t("inventory-repair.blockedBatches"), impact.safetyGateDetails.blockedBatches],
    [t("inventory-repair.scanCoverageError"), impact.safetyGateDetails.scanCoverageError],
  ];

  return (
    <div className="mb-5 space-y-4 rounded-xl border bg-card p-4 shadow-xs">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 font-semibold">
            {impact.allSafetyGatesPassed ? (
              <CheckCircle2 className="h-5 w-5 text-success-soft-foreground" />
            ) : (
              <ShieldAlert className="h-5 w-5 text-warning-soft-foreground" />
            )}
            {t("inventory-repair.historicalReplayProtected")}
          </div>
          <p className="mt-1 max-w-3xl text-xs text-muted-foreground">{t("inventory-repair.readOnlyCalculation")}</p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant={impact.allSafetyGatesPassed ? "default" : "outline"}>
            {impact.allSafetyGatesPassed
              ? t("inventory-repair.allSafetyGatesPassed")
              : t("inventory-repair.blockedResolveIssues")}
          </Badge>
          <Button size="sm" variant="outline" onClick={voidAsync(() => previewQuery.refetch())}>
            <RefreshCw className="me-2 h-3.5 w-3.5" /> {t("inventory-repair.refresh")}
          </Button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {[
          [t("inventory-repair.currentRawMaterial"), money(impact.currentRawMaterialAsset)],
          [t("inventory-repair.projectedRawMaterial"), money(impact.projectedRawMaterialAsset)],
          [t("inventory-repair.rawMaterialChange"), money(impact.rawMaterialDifference)],
          [t("inventory-repair.currentNetPosition"), money(impact.currentNetPosition)],
          [t("inventory-repair.projectedNetPosition2"), money(impact.projectedNetPosition)],
        ].map(([label, value]) => (
          <div key={label} className="rounded-lg border bg-muted/20 p-3">
            <div className="text-xs text-muted-foreground">{label}</div>
            <div className="mt-1 text-lg font-bold tabular-nums">{value}</div>
          </div>
        ))}
      </div>

      <HistoricalReplayGateGrid gateEntries={gateEntries} />

      {(preview.missingSupplierTimelineRows?.length ?? 0) > 0 && (
        <div className="rounded-lg border border-destructive-soft-border bg-destructive-soft p-3">
          <div className="mb-2 text-sm font-semibold text-destructive-soft-foreground">
            {t("inventory-repair.suppliersRawMaterial")}
          </div>
          <div className="space-y-1 text-xs">
            {preview.missingSupplierTimelineRows?.map((row) => (
              <div
                key={row.supplierId}
                className="flex flex-wrap justify-between gap-2 rounded-sm border bg-card px-2 py-1.5"
              >
                <span className="font-medium">{row.supplierName}</span>
                <span className="text-destructive-soft-foreground">
                  {[
                    row.hasRawStock ? "raw stock" : null,
                    row.hasAdjustment ? "adjustment" : null,
                    row.hasOwnedSource ? "owned source" : null,
                  ]
                    .filter(Boolean)
                    .join(", ")}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {(preview.unclassifiedAdjustmentRows?.length ?? 0) > 0 && (
        <div className="space-y-2 rounded-lg border border-warning-soft-border bg-warning-soft p-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-warning-soft-foreground">
            <AlertTriangle className="h-4 w-4" />
            {t("inventory-repair.historicalAdditions")}
          </div>
          <p className="text-xs text-muted-foreground">{t("inventory-repair.doNotClassify")}</p>
          <div className="overflow-x-auto rounded-md border bg-card">
            <Table mobileLayout="cards" data-mobile-card-density="compact">
              <SupplierReferenceTableHeader />
              <TableBody>
                {preview.unclassifiedAdjustmentRows?.map((row) => (
                  <TableRow key={row.adjustmentId}>
                    <TableCell>
                      <div className="font-medium">{row.supplierName}</div>
                      <div className="text-xs text-muted-foreground">
                        {row.reference ||
                          row.notes ||
                          t("inventory-repair.adjustment", { adjustmentId: row.adjustmentId })}
                      </div>
                    </TableCell>
                    <TableCell>{row.date}</TableCell>
                    <TableCell className="text-end tabular-nums">{number(row.kg)}</TableCell>
                    <TableCell className="text-end tabular-nums">
                      {money(row.costPerKg)} {row.currencyCode}
                    </TableCell>
                    <TableCell className="text-end">
                      <div className="flex flex-col items-end gap-2">
                        <Input
                          type="text"
                          className="h-9 w-full min-w-52 text-xs"
                          value={basisEvidenceByAdjustment[row.adjustmentId] ?? ""}
                          onChange={(event) =>
                            setBasisEvidenceByAdjustment((prev) => ({
                              ...prev,
                              [row.adjustmentId]: event.target.value,
                            }))
                          }
                          maxLength={1000}
                          placeholder={t("inventory-repair.datedDocument")}
                          aria-label={t("inventory-repair.evidenceAdjustment", {
                            adjustmentId: row.adjustmentId,
                          })}
                          data-testid={`input-replay-adjustment-evidence-${row.adjustmentId}`}
                        />
                        <div className="flex flex-wrap justify-end gap-1">
                          {(["QUANTITY_ONLY", "VALUED_TRANSFER", "OPENING_BALANCE"] as const).map((basis) => (
                            <Button
                              key={basis}
                              size="sm"
                              variant="outline"
                              disabled={
                                classifyMutation.isPending ||
                                (basisEvidenceByAdjustment[row.adjustmentId] ?? "").trim().length < 20
                              }
                              onClick={voidAsync(async () => {
                                const readable = basis.replaceAll("_", " ").toLowerCase();
                                if (
                                  !(await confirmAction({
                                    title: t("inventory-repair.classifyAdjustmentAs", {
                                      adjustmentId: row.adjustmentId,
                                      readable,
                                    }),
                                  }))
                                )
                                  return;
                                classifyMutation.mutate({
                                  adjustmentId: row.adjustmentId,
                                  valuationBasis: basis,
                                  basisEvidence: (basisEvidenceByAdjustment[row.adjustmentId] ?? "").trim(),
                                });
                              })}
                            >
                              {basis === "QUANTITY_ONLY"
                                ? t("inventory-repair.quantityOnly")
                                : basis === "VALUED_TRANSFER"
                                  ? t("inventory-repair.valuedTransfer")
                                  : t("inventory-repair.openingBalance")}
                            </Button>
                          ))}
                        </div>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      )}

      {(preview.blockedBatches?.length ?? 0) > 0 && (
        <div className="rounded-lg border border-destructive-soft-border bg-destructive-soft p-3">
          <div className="mb-2 text-sm font-semibold text-destructive-soft-foreground">
            {t("inventory-repair.blockedBatches")}
          </div>
          <div className="space-y-1 text-xs">
            {preview.blockedBatches?.map((batch) => (
              <div
                key={batch.batchId}
                className="flex flex-wrap justify-between gap-2 rounded-sm border bg-card px-2 py-1.5"
              >
                <span className="font-mono">{batch.batchCode}</span>
                <span className="text-destructive-soft-foreground">{batch.reasons.join(", ")}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="overflow-x-auto rounded-lg border">
        <SupplierImpactTable rows={impact.supplierImpacts} />
      </div>

      <div className="text-xs text-muted-foreground">
        {tNode("inventory-repair.completedBatches", {
          completedBatchesAffected: <strong>{impact.completedBatchesAffected}</strong>,
          availableBalesAffected: <strong>{impact.availableBalesAffected}</strong>,
          finalizedBalesExcluded: <strong>{impact.finalizedBalesExcluded}</strong>,
          money: <strong>{money(impact.otherLedgerEffect)}</strong>,
        })}
      </div>
    </div>
  );
}

function SupplierReferenceTableHeader() {
  const { t } = useModuleTranslation(inventoryRepairCatalog);
  return (
    <TableHeader>
      <TableRow>
        <TableHead>{t("inventory-repair.supplierReference")}</TableHead>
        <TableHead>{t("inventory-repair.date")}</TableHead>
        <TableHead className="text-end">{t("inventory-repair.kg")}</TableHead>
        <TableHead className="text-end">{t("inventory-repair.recordedCostKg")}</TableHead>
        <TableHead className="text-end">{t("inventory-repair.classify")}</TableHead>
      </TableRow>
    </TableHeader>
  );
}

function SupplierImpactTable({ rows }: { rows: FinancialImpact["supplierImpacts"] }) {
  const { t } = useModuleTranslation(inventoryRepairCatalog);
  return (
    <DataTable
      rows={rows}
      rowKey={(row) => row.supplierId}
      columns={[
        {
          id: "supplier",
          header: t("inventory-repair.supplier"),
          className: "font-medium",
          cell: (row) => row.supplierName,
        },
        {
          id: "remainingKg",
          header: t("inventory-repair.remainingKg"),
          align: "end",
          className: "tabular-nums",
          cell: (row) => number(row.replayRemainingKg),
        },
        {
          id: "currentRate",
          header: t("inventory-repair.currentRate"),
          align: "end",
          className: "font-mono",
          cell: (row) => formatUsd(row.currentStoredRate, 8),
        },
        {
          id: "replayRate",
          header: t("inventory-repair.replayRate"),
          align: "end",
          className: "font-mono",
          cell: (row) => formatUsd(row.endingExpectedRate, 8),
        },
        {
          id: "currentValue",
          header: t("inventory-repair.currentValue"),
          align: "end",
          className: "tabular-nums",
          cell: (row) => money(row.currentValue),
        },
        {
          id: "projectedValue",
          header: t("inventory-repair.projectedValue"),
          align: "end",
          className: "tabular-nums",
          cell: (row) => money(row.projectedValue),
        },
        {
          id: "change",
          header: t("inventory-repair.change"),
          align: "end",
          className: (row) =>
            `font-semibold tabular-nums ${row.valueDifference < 0 ? "text-destructive-soft-foreground" : "text-success-soft-foreground"}`,
          cell: (row) => money(row.valueDifference),
        },
      ]}
    />
  );
}
