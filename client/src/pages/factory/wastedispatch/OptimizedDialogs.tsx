/**
 * The three dialogs of the optimized waste dispatch page.
 *
 * Each one stands between a click and something irreversible — writing bales
 * off as waste, deleting a dispatch and restoring its bales, printing the
 * record — so they are kept together and given the figures to display rather
 * than the state to read. The page owns the state; these only render it and
 * report back which button was pressed.
 *
 * Extracted from WasteDispatchOptimized.tsx during the god-file split.
 */
import { formatFixed } from "@/lib/format";
import { Loader2, Trash2 } from "lucide-react";
import { ExportButton } from "@/components/export/ReportExportMenu";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

import { printDispatchDocument } from "./optimizedPrint";
import type { HistoryBale, PrintDispatch } from "./optimizedTypes";
import { useWasteDispatchMoney } from "./useWasteDispatchMoney";
import { WasteDispatchViewingAmount } from "./WasteDispatchViewingAmount";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog } from "@/i18n/catalog/factory-raw";

export function ConfirmDisposalDialog({
  open,
  onOpenChange,
  baleCount,
  weight,
  cost,
  dispatchDate,
  notes,
  isPending,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  baleCount: number;
  weight: number;
  cost: number;
  dispatchDate: string;
  notes: string;
  isPending: boolean;
  onConfirm: () => void;
}) {
  const { t } = useModuleTranslation(factoryRawCatalog);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-destructive">
            <Trash2 className="h-5 w-5" /> {t("factory-raw.confirmWasteDisposal")}
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-3 py-2">
          <p className="text-sm text-muted-foreground">{t("factory-raw.youAreAboutTo")}</p>
          <DisposalSummary {...{ baleCount, weight, cost, dispatchDate, notes }} />
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isPending}>
            {t("factory-raw.cancel")}
          </Button>
          <Button
            variant="destructive"
            onClick={onConfirm}
            disabled={isPending || baleCount === 0}
            data-testid="button-confirm-dispatch"
          >
            {isPending ? (
              <>
                <Loader2 className="me-2 h-4 w-4 animate-spin" /> {t("factory-raw.processing")}
              </>
            ) : (
              <>
                <Trash2 className="me-2 h-4 w-4" /> {t("factory-raw.confirmDisposal")}
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function DeleteDispatchDialog({
  dispatchId,
  onClose,
  isPending,
  onConfirm,
}: {
  dispatchId: number | null;
  onClose: () => void;
  isPending: boolean;
  onConfirm: (dispatchId: number) => void;
}) {
  const { t } = useModuleTranslation(factoryRawCatalog);
  return (
    <Dialog
      open={dispatchId !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-destructive">
            <Trash2 className="h-5 w-5" /> {t("factory-raw.deleteWasteDispatch")}
          </DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">{t("factory-raw.thisWillDeleteThe")}</p>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onClose} disabled={isPending}>
            {t("factory-raw.cancel")}
          </Button>
          <Button
            variant="destructive"
            disabled={isPending}
            onClick={() => {
              if (dispatchId !== null) onConfirm(dispatchId);
            }}
            data-testid="button-confirm-delete-dispatch"
          >
            {isPending ? (
              <>
                <Loader2 className="me-2 h-4 w-4 animate-spin" /> {t("factory-raw.deleting")}
              </>
            ) : (
              <>
                <Trash2 className="me-2 h-4 w-4" /> {t("factory-raw.deleteRestoreBales")}
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function PrintDispatchDialog({
  printData,
  onClose,
}: {
  printData: { dispatch: PrintDispatch; bales: HistoryBale[] } | null;
  onClose: () => void;
}) {
  const { t } = useModuleTranslation(factoryRawCatalog);
  const fmt = useWasteDispatchMoney();
  return (
    <Dialog
      open={printData !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("factory-raw.wasteDispatchCreated")}</DialogTitle>
        </DialogHeader>
        {printData && (
          <div className="space-y-2 text-sm">
            <p>
              <span className="text-muted-foreground">{t("factory-raw.dispatch")}</span>{" "}
              {printData.dispatch.dispatchNumber}
            </p>
            <p>
              <span className="text-muted-foreground">{t("factory-raw.bales3")}</span> {printData.bales.length}
            </p>
            <p>
              <span className="text-muted-foreground">{t("factory-raw.weight")}</span>{" "}
              {formatFixed(
                printData.bales.reduce((sum, bale) => sum + bale.weightKg, 0),
                1
              )}{" "}
              {t("factory-raw.kg2")}
            </p>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t("factory-raw.close")}
          </Button>
          <ExportButton
            kind="print"
            variant="default"
            onClick={() => {
              if (printData) printDispatchDocument(printData.dispatch, printData.bales, fmt);
            }}
          />
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DisposalSummary({
  baleCount,
  weight,
  cost,
  dispatchDate,
  notes,
}: Pick<Parameters<typeof ConfirmDisposalDialog>[0], "baleCount" | "weight" | "cost" | "dispatchDate" | "notes">) {
  const { t, tNode } = useModuleTranslation(factoryRawCatalog);
  return (
    <div className="space-y-1.5 rounded-md border border-destructive/20 bg-destructive/5 p-3">
      <div className="flex justify-between text-sm">
        <span className="text-muted-foreground">{t("factory-raw.bales")}</span>
        <span className="font-medium">{baleCount}</span>
      </div>
      <div className="flex justify-between text-sm">
        <span className="text-muted-foreground">{t("factory-raw.totalWeight")}</span>
        <span className="font-medium">{tNode("factory-raw.kg24", { weight: formatFixed(weight, 1) })}</span>
      </div>
      <div className="flex justify-between text-sm">
        <span className="text-muted-foreground">{t("factory-raw.costWrittenOff")}</span>
        <span className="font-medium text-destructive">
          <WasteDispatchViewingAmount value={cost} />
        </span>
      </div>
      <div className="flex justify-between text-sm">
        <span className="text-muted-foreground">{t("factory-raw.date")}</span>
        <span className="font-medium">{dispatchDate}</span>
      </div>
      {notes && (
        <div className="flex justify-between text-sm">
          <span className="text-muted-foreground">{t("factory-raw.notes")}</span>
          <span className="max-w-xs text-end font-medium">{notes}</span>
        </div>
      )}
    </div>
  );
}
