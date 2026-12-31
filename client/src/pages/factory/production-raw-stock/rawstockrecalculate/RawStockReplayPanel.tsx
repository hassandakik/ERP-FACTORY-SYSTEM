import { formatUsd } from "@/lib/moneyDisplay";
import type { SupplierRatePreviewRow } from "@/pages/factory/production-raw-stock/rawstockrecalculate/types";
import type { DataTableColumn } from "@/components/ui/data-table";
import { AlertTriangle, CheckCircle2, ShieldCheck } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ConfirmationPhraseField } from "@/components/ConfirmationPhraseField";
import { DataTable } from "@/components/ui/data-table";

import { HISTORICAL_REPLAY_CONFIRM_PHRASE, isHistoricalReplayConfirmed } from "./replayConfirmation";
import { useRawStockRecalculate } from "../useRawStockRecalculate";
import { useRawStockReplayPanelModel } from "./RawStockReplayPanelModel";
import { RawStockReplayTab } from "./RawStockReplayTab";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog, FactoryRawMessage } from "@/i18n/catalog/factory-raw";

type RawStockReplayRow = { r: SupplierRatePreviewRow; delta: number };

export interface RawStockReplayPanelProps {
  rawStock: ReturnType<typeof useRawStockRecalculate>;
}

const RAW_STOCK_REPLAY_PANEL_COLUMNS: DataTableColumn<RawStockReplayRow>[] = [
  {
    id: "supplier",
    header: <FactoryRawMessage k="factory-raw.supplier" />,
    className: "text-sm font-medium",
    cell: ({ r }) => r.supplierName,
  },
  {
    id: "currentRate",
    header: <FactoryRawMessage k="factory-raw.currentRate" />,
    numeric: true,
    className: "font-mono text-xs",
    cell: ({ r }) => <>{formatUsd(r.oldRate, 6)}</>,
  },
  {
    id: "newRate",
    header: <FactoryRawMessage k="factory-raw.newRate" />,
    numeric: true,
    className: "font-mono text-xs",
    cell: ({ r }) => <>{formatUsd(r.newRate, 6)}</>,
  },
  {
    id: "column4",
    header: "Δ",
    numeric: true,
    className: ({ delta }) =>
      `font-mono text-xs ${delta > 0 ? "text-destructive-soft-foreground" : "text-success-soft-foreground"}`,
    cell: ({ delta }) => (
      <>
        {delta > 0 ? "+" : ""}
        {delta.toFixed(6)}
      </>
    ),
  },
];

export function RawStockReplayPanel({ rawStock }: RawStockReplayPanelProps) {
  const { t, tNode } = useModuleTranslation(factoryRawCatalog);
  const m = useRawStockReplayPanelModel({ rawStock });

  return (
    <>
      {/* ── Tab: Historical Cost Replay ─────────────────────────────────── */}
      <RawStockReplayTab m={m} />

      {/* ── Historical Replay Confirmation Dialog ─────────────────────────── */}
      {/* Requires the admin to type exactly "APPLY HISTORICAL REPLAY" before the
          mutation fires — prevents accidental one-click financial corrections. */}
      <Dialog
        open={m.showReplayConfirmDialog}
        onOpenChange={(open) => {
          if (!open) {
            m.setShowReplayConfirmDialog(false);
            m.setReplayConfirmText("");
          }
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-success-soft-foreground" />
              {t("factory-raw.confirmHistoricalCostReplay")}
            </DialogTitle>
            <DialogDescription className="text-xs space-y-2 pt-1">
              {/* FIX 6: Read scope counts from preparedReplayToken.scope (exact write scope),
                  NOT from replayPreview.summary (which is global, not scoped to selection). */}
              {m.preparedReplayToken?.scope ? (
                <span className="block">
                  {tNode("factory-raw.thisWillUpdateSupplier", {
                    suppliers: <strong>{m.preparedReplayToken.scope.suppliers}</strong>,
                    containers: <strong>{m.preparedReplayToken.scope.containers}</strong>,
                    supplierSources: <strong>{m.preparedReplayToken.scope.supplierSources}</strong>,
                    batches: <strong>{m.preparedReplayToken.scope.batches}</strong>,
                    availableBales: <strong>{m.preparedReplayToken.scope.availableBales}</strong>,
                  })}
                  {m.preparedReplayToken.scope.finalizedBales > 0 && (
                    <span>
                      {" "}
                      {tNode("factory-raw.includingFinalizedBaleS", {
                        finalizedBales: m.preparedReplayToken.scope.finalizedBales,
                      })}
                    </span>
                  )}
                  {m.preparedReplayToken.scope.blockedBatches > 0 && (
                    <span className="text-warning-soft-foreground">
                      {" "}
                      {tNode("factory-raw.batchEsBlockedFrom", {
                        blockedBatches: m.preparedReplayToken.scope.blockedBatches,
                      })}
                    </span>
                  )}
                  .
                  <br />
                  {t("factory-raw.thisChangesHistoricalCosts")}
                </span>
              ) : m.replayPreview ? (
                <span className="block">
                  {tNode("factory-raw.thisWillApplyThe", {
                    count: <strong>{m.preparedReplayToken?.safeSupplierIds?.length ?? 0}</strong>,
                  })}
                  <br />
                  {t("factory-raw.thisChangesHistoricalCosts")}
                </span>
              ) : null}
            </DialogDescription>
          </DialogHeader>

          <ProjectionWarning message={m.preparedReplayToken?.projectionError} />
          <ConfirmationPhraseField
            id="replay-confirm-input"
            phrase={HISTORICAL_REPLAY_CONFIRM_PHRASE}
            value={m.replayConfirmText}
            onChange={m.setReplayConfirmText}
            disabled={m.replayApplyMutation.isPending}
            autoFocus
          />
          <DialogFooter className="gap-2 pt-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                m.setShowReplayConfirmDialog(false);
                m.setReplayConfirmText("");
              }}
            >
              {t("factory-raw.cancel")}
            </Button>
            {/* FIX 12: Apply uses the stored token from the Prepare step — no second dry-run. */}
            <Button
              size="sm"
              disabled={
                !isHistoricalReplayConfirmed(m.replayConfirmText) ||
                m.replayApplyMutation.isPending ||
                !m.preparedReplayToken?.confirmationToken
              }
              onClick={() => {
                if (
                  !isHistoricalReplayConfirmed(m.replayConfirmText) ||
                  m.replayApplyMutation.isPending ||
                  !m.preparedReplayToken?.confirmationToken
                )
                  return;
                m.replayApplyMutation.mutate(
                  {
                    // DEFECT 3 FIX: Use the supplier IDs stored in the prepared token,
                    // not the current UI selection state. The token was signed with
                    // safeSupplierIds — sending a different set would fail the server's
                    // supplier guard and could expand scope beyond what was reviewed.
                    supplierIds: m.preparedReplayToken.safeSupplierIds,
                    includeCompletedBatches: m.includeCompletedBatches,
                    confirmationToken: m.preparedReplayToken.confirmationToken,
                  },
                  {
                    onSettled: () => {
                      m.setShowReplayConfirmDialog(false);
                      m.setReplayConfirmText("");
                      m.setPreparedReplayToken(null);
                    },
                  }
                );
              }}
              className="gap-2"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {m.replayApplyMutation.isPending ? t("factory-raw.applying2") : t("factory-raw.applyHistoricalReplay")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Recompute Supplier Rates — dry-run preview & confirmation dialog ── */}
      <Dialog
        open={m.showRecomputeDialog}
        onOpenChange={(open) => {
          if (!open) {
            m.setShowRecomputeDialog(false);
            m.setRecomputePreviewRows(null);
          }
        }}
      >
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <ReplayDialogHeader />

          {m.recomputePreviewRows && (
            <div className="space-y-3 mt-2">
              {/* Suppliers that would change */}
              {m.recomputePreviewRows.filter((r) => !r.skipped).length > 0 && (
                <div className="border rounded-md overflow-hidden">
                  <div className="bg-muted/50 px-3 py-1.5 text-xs font-medium text-muted-foreground">
                    {t("factory-raw.wouldUpdate")}
                    {m.recomputePreviewRows.filter((r) => !r.skipped).length} {t("factory-raw.suppliers2")}
                  </div>
                  <DataTable
                    columns={RAW_STOCK_REPLAY_PANEL_COLUMNS}
                    rows={m.recomputePreviewRows
                      .filter((r) => !r.skipped)
                      .map((r) => {
                        const delta = r.newRate - r.oldRate;
                        return { r, delta };
                      })}
                    rowKey={({ r }) => r.supplierId}
                  />
                </div>
              )}

              {/* Skipped suppliers */}
              {m.recomputePreviewRows.filter((r) => !!r.skipped).length > 0 && (
                <p className="text-xs text-muted-foreground">
                  {m.recomputePreviewRows.filter((r) => !!r.skipped).length} {t("factory-raw.supplierSSkippedAlready")}
                </p>
              )}

              {/* DEFECT 13 FIX: Apply button removed — deprecated, use Historical Replay. */}
              <div className="flex justify-end gap-2 pt-2">
                <p className="text-xs text-warning-soft-foreground me-auto mt-1 font-medium">
                  {tNode("factory-raw.applyingIsDeprecatedUse", {
                    strong: <strong>{t("factory-raw.historicalCostReplay")}</strong>,
                  })}
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    m.setShowRecomputeDialog(false);
                    m.setRecomputePreviewRows(null);
                  }}
                >
                  {t("factory-raw.close")}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function ReplayDialogHeader() {
  const { t, tNode } = useModuleTranslation(factoryRawCatalog);
  return (
    <DialogHeader>
      <DialogTitle className="flex items-center gap-2">
        <AlertTriangle className="h-4 w-4 text-warning-soft-foreground" />
        {t("factory-raw.confirmRecomputeSupplierRates")}
      </DialogTitle>
      <DialogDescription className="text-xs">
        {tNode("factory-raw.thisWillOverwriteEach", {
          strong: <strong>{t("factory-raw.allTimeReceiptWeighted")}</strong>,
          strong2: <strong>{t("factory-raw.movingAverageFormula")}</strong>,
        })}
        <br />
        <br />
        <span className="text-warning-soft-foreground font-medium">{t("factory-raw.ifYouAccidentallyClicked")}</span>
      </DialogDescription>
    </DialogHeader>
  );
}

function ProjectionWarning({ message }: { message: string | null | undefined }) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="border border-warning-soft-border bg-warning-soft rounded-md p-3 text-xs text-warning-soft-foreground"
    >
      {message}
    </div>
  );
}
