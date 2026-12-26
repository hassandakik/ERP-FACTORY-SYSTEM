import { lookupReferenceNumber } from "./lookupReferenceNumber";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ChangeLinkedProductDialog, type BarcodeLookupModel } from "./ChangeLinkedProductDialog";
import { SwapBaleDialog } from "./SwapBaleDialog";
import { ReturnToStockDialog } from "./BarcodeAdminReturnDialog";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { barcodelookupCatalog } from "@/i18n/catalog/barcodelookup";

export function BarcodeAdminDialogs({ model }: { model: BarcodeLookupModel }) {
  const { t, tNode } = useModuleTranslation(barcodelookupCatalog);
  const {
    referenceNumber,
    legacyMissingRecord,
    recoverRecordOnly,
    restoreBaleId,
    locationId,
    setLocationId,
    weightKg,
    setWeightKg,
    totalCost,
    setTotalCost,
    stockEntryDate,
    setStockEntryDate,
    confirmedStock,
    setConfirmedStock,
    recoveryLocations,
    reconstructionReady,
  } = useBaleRecovery(model);
  return (
    <>
      <Dialog
        open={model.showRestoreDeletedDialog}
        onOpenChange={(open) => {
          if (model.restoreDeletedMutation.isPending) return;
          model.setShowRestoreDeletedDialog(open);
          if (!open) model.setRestoreReason("");
        }}
      >
        <DialogContent className="max-w-md" data-testid="dialog-restore-deleted-bale">
          <DialogHeader>
            <DialogTitle>
              {legacyMissingRecord
                ? t("barcodelookup.recoverMissingBale")
                : recoverRecordOnly
                  ? t("barcodelookup.recoverDeletedBale")
                  : t("barcodelookup.restoreDeletedBale")}
            </DialogTitle>
            <DialogDescription>
              <span className="block">
                {recoverRecordOnly ? `${t("barcodelookup.recoverDeletedRecord")} ` : `${t("barcodelookup.restore")} `}
                <span className="font-mono font-semibold">{referenceNumber}</span>
                {legacyMissingRecord
                  ? ` ${t("barcodelookup.usingSurvivingLabel")}`
                  : recoverRecordOnly
                    ? ` ${t("barcodelookup.auditHistory")}`
                    : ` ${t("barcodelookup.originalLocation")}`}
              </span>
              <span className="mt-2 block">
                {recoverRecordOnly ? t("barcodelookup.baleRemainDeletedNo") : t("barcodelookup.originalStockDebit")}
              </span>
            </DialogDescription>
          </DialogHeader>
          {legacyMissingRecord && (
            <div className="space-y-3 text-sm">
              <p className="text-muted-foreground">{t("barcodelookup.originalRowMissing")}</p>
              <label className="block">
                {t("barcodelookup.originalStock")}
                <select
                  className="mt-1 block w-full rounded-md border bg-background p-2"
                  value={locationId}
                  onChange={(e) => setLocationId(e.target.value)}
                >
                  <option value="">{t("barcodelookup.selectVerified")}</option>
                  {recoveryLocations
                    .filter((l) => l.active !== false)
                    .map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                </select>
              </label>
              <label className="block">
                {t("barcodelookup.verifiedWeightKg")}
                <input
                  className="mt-1 block w-full rounded-md border bg-background p-2"
                  inputMode="decimal"
                  value={weightKg}
                  onChange={(e) => setWeightKg(e.target.value)}
                />
              </label>
              <label className="block">
                {t("barcodelookup.originalTotalBale")}
                <input
                  className="mt-1 block w-full rounded-md border bg-background p-2"
                  inputMode="decimal"
                  value={totalCost}
                  onChange={(e) => setTotalCost(e.target.value)}
                  placeholder={t("barcodelookup.enterVerifiedCost")}
                />
              </label>
              <label className="block">
                {t("barcodelookup.originalStockEntry")}
                <input
                  className="mt-1 block w-full rounded-md border bg-background p-2"
                  type="date"
                  value={stockEntryDate}
                  onChange={(e) => setStockEntryDate(e.target.value)}
                />
              </label>
              <label className="flex items-start gap-2">
                <input
                  type="checkbox"
                  checked={confirmedStock}
                  onChange={(e) => setConfirmedStock(e.target.checked)}
                  className="mt-1"
                />
                {t("barcodelookup.iPhysicallyVerified")}
              </label>
            </div>
          )}
          {recoverRecordOnly && (
            <div className="space-y-2">
              <label htmlFor="bale-restore-reason" className="text-sm font-medium">
                {t("barcodelookup.reasonRestoration")}
              </label>
              <Textarea
                id="bale-restore-reason"
                value={model.restoreReason}
                onChange={(event) => model.setRestoreReason(event.target.value)}
                placeholder={t("barcodelookup.whyBaleBeingReturned")}
                maxLength={500}
                data-testid="input-restore-bale-reason"
              />
            </div>
          )}
          <DialogFooter className="gap-2 flex-wrap">
            <Button
              variant="outline"
              onClick={() => model.setShowRestoreDeletedDialog(false)}
              disabled={model.restoreDeletedMutation.isPending}
            >
              {t("barcodelookup.cancel")}
            </Button>
            <Button
              disabled={
                model.restoreDeletedMutation.isPending ||
                (recoverRecordOnly && !model.restoreReason.trim()) ||
                !restoreBaleId ||
                !reconstructionReady
              }
              onClick={() => {
                const baleId = restoreBaleId;
                if (baleId && (!recoverRecordOnly || model.restoreReason.trim()) && reconstructionReady) {
                  model.restoreDeletedMutation.mutate({
                    baleId,
                    reason: recoverRecordOnly
                      ? model.restoreReason.trim()
                      : "Deleted bale restoration to stock confirmed by the operator",
                    ...(recoverRecordOnly ? { recoverRecordOnly: true } : {}),
                    ...(legacyMissingRecord
                      ? {
                          legacyReconstruction: {
                            locationId: Number(locationId),
                            weightKg,
                            totalCost,
                            stockEntryDate,
                            confirmedExistingStock: true as const,
                          },
                        }
                      : {}),
                  });
                }
              }}
              data-testid="button-confirm-restore-deleted-bale"
            >
              {model.restoreDeletedMutation.isPending
                ? t("barcodelookup.restoring")
                : recoverRecordOnly
                  ? t("barcodelookup.confirmRecoverRecord")
                  : t("barcodelookup.confirmRestoreStock")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={model.showDeleteDialog} onOpenChange={model.setShowDeleteDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("barcodelookup.deleteBaleEverywhere")}</DialogTitle>
            <DialogDescription>
              {tNode("barcodelookup.permanentlySoft", {
                referenceNumber: <span className="font-mono font-semibold">{referenceNumber}</span>,
              })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 flex-wrap">
            <Button
              variant="outline"
              onClick={() => model.setShowDeleteDialog(false)}
              disabled={model.deleteBaleMutation.isPending}
            >
              {t("barcodelookup.cancel")}
            </Button>
            <Button
              variant="destructive"
              disabled={model.deleteBaleMutation.isPending}
              onClick={() => referenceNumber && model.deleteBaleMutation.mutate(referenceNumber)}
              data-testid="button-confirm-delete-bale"
            >
              {model.deleteBaleMutation.isPending ? t("barcodelookup.deleting") : t("barcodelookup.yesDeleteBale")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ChangeLinkedProductDialog model={model} referenceNumber={referenceNumber} />

      <SwapBaleDialog model={model} referenceNumber={referenceNumber} />

      <ReturnToStockDialog model={model} referenceNumber={referenceNumber} />
    </>
  );
}

function useBaleRecovery(model: BarcodeLookupModel) {
  const referenceNumber = lookupReferenceNumber(model.referenceResult);
  const legacyMissingRecord = model.referenceResult?.legacyMissingRecord === true;
  const recoverRecordOnly = legacyMissingRecord || model.referenceResult?.baleInfo?.archivedRecord === true;
  const restoreBaleId =
    model.referenceResult?.baleInfo?.id ??
    (legacyMissingRecord ? model.referenceResult?.labelPrint?.productionBaleId : null);
  const { selectedCompany } = useCompany();
  const [locationId, setLocationId] = useState("");
  const [weightKg, setWeightKg] = useState("");
  const [totalCost, setTotalCost] = useState("");
  const [stockEntryDate, setStockEntryDate] = useState("");
  const [confirmedStock, setConfirmedStock] = useState(false);
  const { data: recoveryLocations = [] } = useQuery<{ id: number; name: string; active?: boolean }[]>({
    queryKey: companyQueryKey(API.locations.list.path, selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id && legacyMissingRecord && model.showRestoreDeletedDialog),
  });
  const labelWeightKg = model.referenceResult?.labelPrint?.approxWeightKg;
  useEffect(() => {
    setLocationId("");
    setWeightKg(legacyMissingRecord ? String(labelWeightKg ?? "") : "");
    setTotalCost("");
    setStockEntryDate("");
    setConfirmedStock(false);
  }, [referenceNumber, legacyMissingRecord, labelWeightKg, selectedCompany?.id, model.showRestoreDeletedDialog]);
  const reconstructionReady =
    !legacyMissingRecord || validStockEvidence(locationId, weightKg, totalCost, stockEntryDate, confirmedStock);
  return {
    referenceNumber,
    legacyMissingRecord,
    recoverRecordOnly,
    restoreBaleId,
    locationId,
    setLocationId,
    weightKg,
    setWeightKg,
    totalCost,
    setTotalCost,
    stockEntryDate,
    setStockEntryDate,
    confirmedStock,
    setConfirmedStock,
    recoveryLocations,
    reconstructionReady,
  };
}

function validStockEvidence(
  locationId: string,
  weightKg: string,
  totalCost: string,
  stockEntryDate: string,
  confirmedStock: boolean
) {
  return (
    Number(locationId) > 0 &&
    /^\d{1,10}(\.\d{1,3})?$/.test(weightKg) &&
    Number(weightKg) > 0 &&
    /^\d{1,10}(\.\d{1,7})?$/.test(totalCost) &&
    !!stockEntryDate &&
    confirmedStock
  );
}
