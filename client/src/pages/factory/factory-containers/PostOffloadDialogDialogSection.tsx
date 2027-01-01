import { formatUsd } from "@/lib/moneyDisplay";
import type { ContainerWithSupplier } from "@/pages/factory/factory-containers/otwHelpers";
// Extracted from ./PostOffloadDialog.tsx to keep that module under the source-size cap.
import { AlertTriangle, ChevronDown, ChevronUp, Pencil, PlusCircle, RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { MutationResultPanel } from "./postoffloaddialog/components/MutationResultPanel";
import { usePostOffloadDialogState } from "./usePostOffloadDialogState";
import { PostOffloadDialogDialogSectionContent } from "./PostOffloadDialogDialogSectionContent";

import { toIsoLocalDate, formatDate } from "@/lib/format/dates";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryContainersCatalog } from "@/i18n/catalog/factory-containers";
export function PostOffloadDialogDialogSection({
  activeCharges,
  chargeHistory,
  container,
  createResult,
  handleClose,
  historyExpanded,
  ledgerAccounts,
  newCharges,
  postOffloadMutation,
  setCreateResult,
  setHistoryExpanded,
  setNewCharges,
  setTxDate,
  setUndoCharge,
  setUndoDate,
  startEdit,
  txDate,
  undoneCharges,
  wrapAdminAction,
}: Pick<
  ReturnType<typeof usePostOffloadDialogState>,
  | "activeCharges"
  | "chargeHistory"
  | "container"
  | "createResult"
  | "handleClose"
  | "historyExpanded"
  | "ledgerAccounts"
  | "newCharges"
  | "postOffloadMutation"
  | "setCreateResult"
  | "setHistoryExpanded"
  | "setNewCharges"
  | "setTxDate"
  | "setUndoCharge"
  | "setUndoDate"
  | "startEdit"
  | "txDate"
  | "undoneCharges"
  | "wrapAdminAction"
>) {
  const { t, tNode } = useModuleTranslation(factoryContainersCatalog);
  return (
    <Dialog
      open={!!container}
      onOpenChange={(v) => {
        if (!v) handleClose();
      }}
    >
      <DialogContent className="max-w-2xl max-h-[90vh] flex flex-col">
        <PostOffloadChargesDialogHeader container={container} />

        <div className="flex-1 overflow-y-auto space-y-5 py-2">
          {createResult ? (
            <MutationResultPanel result={createResult} />
          ) : (
            <>
              {/* ── Charge history section ─────────────────────────────── */}
              {chargeHistory.length > 0 && (
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => setHistoryExpanded((v) => !v)}
                    className="flex items-center gap-1 text-sm font-semibold w-full text-start"
                  >
                    {t("factory-containers.postOffloadChargeHistory")}
                    {historyExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                  </button>

                  {historyExpanded && (
                    <div className="border rounded-md divide-y text-sm">
                      {/* Active charges */}
                      {activeCharges.map((charge) => {
                        const isLegacy = charge.supplierLockedRateBefore === null;
                        return (
                          <div key={charge.id} className="px-3 py-2.5 space-y-1">
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex-1 min-w-0">
                                <p className="font-medium truncate">{charge.description}</p>
                                <p className="text-muted-foreground text-xs">
                                  {charge.currencyCode} {parseFloat(charge.amount).toFixed(2)}
                                  {charge.fxRateToUsd && charge.currencyCode !== "USD"
                                    ? ` × ${parseFloat(charge.fxRateToUsd).toFixed(6)} = ${formatUsd(parseFloat(charge.amount) * parseFloat(charge.fxRateToUsd), 4)}`
                                    : ""}
                                  {" · "}
                                  {charge.fxRateConfirmed ? (
                                    <span className="text-success-soft-foreground">{t("factory-containers.fx")}</span>
                                  ) : (
                                    <span className="text-warning-soft-foreground">
                                      {t("factory-containers.fxUnconfirmed")}
                                    </span>
                                  )}
                                  {charge.fxRateDate ? ` · ${charge.fxRateDate}` : ""}
                                </p>
                                {charge.supplierInventoryValueDeltaUsd && (
                                  <p className="text-xs text-muted-foreground">
                                    {tNode("factory-containers.inventoryImpact", {
                                      supplierInventoryValueDeltaUsd: parseFloat(
                                        charge.supplierInventoryValueDeltaUsd
                                      ).toFixed(4),
                                    })}
                                  </p>
                                )}
                                {isLegacy && (
                                  <p className="text-xs text-warning-soft-foreground flex items-center gap-1">
                                    <AlertTriangle className="h-3 w-3" />{" "}
                                    {t("factory-containers.legacyRateInputRequired")}
                                  </p>
                                )}
                              </div>
                              <div className="flex gap-1 shrink-0">
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-7 w-7"
                                  onClick={() => startEdit(charge)}
                                  title={t("factory-containers.editCharge")}
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-7 w-7 text-destructive-soft-foreground hover:text-destructive-soft-foreground"
                                  onClick={() => {
                                    setUndoCharge(charge);
                                    setUndoDate(toIsoLocalDate(new Date()));
                                  }}
                                  title={t("factory-containers.undoCharge")}
                                >
                                  <RotateCcw className="h-3.5 w-3.5" />
                                </Button>
                              </div>
                            </div>
                          </div>
                        );
                      })}

                      {/* Undone charges */}
                      {undoneCharges.map((charge) => (
                        <div key={charge.id} className="px-3 py-2 opacity-50">
                          <div className="flex items-center gap-2">
                            <Trash2 className="h-3.5 w-3.5 text-destructive-soft-foreground shrink-0" />
                            <span className="text-muted-foreground text-xs line-through">{charge.description}</span>
                            <span className="text-muted-foreground text-xs ms-auto shrink-0">
                              {tNode("factory-containers.undone", {
                                currencyCode: charge.currencyCode,
                                amount: parseFloat(charge.amount).toFixed(2),
                                value: charge.deletedAt ? formatDate(charge.deletedAt) : "",
                              })}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* ── Add new charge form ────────────────────────────────── */}
              <PostOffloadDialogDialogSectionContent
                container={container}
                ledgerAccounts={ledgerAccounts}
                newCharges={newCharges}
                setNewCharges={setNewCharges}
                setTxDate={setTxDate}
                txDate={txDate}
              />
            </>
          )}
        </div>

        <DialogFooter className="gap-2 pt-2 border-t">
          <Button variant="outline" onClick={handleClose}>
            {createResult ? t("factory-containers.close") : t("factory-containers.cancel")}
          </Button>
          {!createResult && newCharges.some((c) => parseFloat(c.amount || "0") > 0) && (
            <Button
              onClick={() => {
                if (!container) return;
                const valid = newCharges.filter((c) => parseFloat(c.amount || "0") > 0);
                wrapAdminAction(
                  () =>
                    postOffloadMutation.mutate({
                      containerId: container.id,
                      txDate: txDate || toIsoLocalDate(new Date()),
                      charges: valid.map((c) => ({
                        description: c.description || t("factory-containers.postOffloadCharge"),
                        amount: c.amount,
                        currencyCode: c.currencyCode || "USD",
                        ledgerAccountId: c.ledgerAccountId ? parseInt(c.ledgerAccountId) : null,
                        supplierId: c.supplierId ? parseInt(c.supplierId) : null,
                      })),
                    }),
                  t("factory-containers.addPostOffloadCharges")
                );
              }}
              isLoading={postOffloadMutation.isPending && t("factory-containers.saving2")}
              data-testid="button-confirm-post-offload-charges"
            >
              {t("factory-containers.saveCharges")}
            </Button>
          )}
          {createResult && (
            <Button variant="outline" onClick={() => setCreateResult(null)}>
              {t("factory-containers.addMore")}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PostOffloadChargesDialogHeader({ container }: { container: ContainerWithSupplier | null }) {
  const { t, tNode } = useModuleTranslation(factoryContainersCatalog);
  return (
    <DialogHeader>
      <DialogTitle className="flex items-center gap-2">
        <PlusCircle className="h-5 w-5 text-brand-soft-foreground" />
        {t("factory-containers.postOffloadCharges")}
      </DialogTitle>
      <DialogDescription>
        {tNode("factory-containers.containerChargesHereUpdate", {
          containerNumber: <strong>{container?.containerNumber}</strong>,
        })}
      </DialogDescription>
    </DialogHeader>
  );
}
