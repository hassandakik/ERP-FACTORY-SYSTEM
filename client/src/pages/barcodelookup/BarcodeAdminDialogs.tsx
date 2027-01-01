import { lookupReferenceNumber } from "./lookupReferenceNumber";
import { z } from "zod";
import { useFormDialogForm, useFormDialogValue } from "@/components/form-dialog/useFormDialogForm";
import { useEffect } from "react";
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
import { FormDialog } from "@/components/form-dialog/FormDialog";

export function BarcodeAdminDialogs({ model }: { model: BarcodeLookupModel }) {
  const { t, tNode } = useModuleTranslation(barcodelookupCatalog);
  const {
    form,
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
  const restore = async () => {
    if (!restoreBaleId || (recoverRecordOnly && !model.restoreReason.trim()) || !reconstructionReady) return;
    await model.restoreDeletedMutation.mutateAsync({
      baleId: restoreBaleId,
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
  };
  return (
    <>
      <FormDialog
        open={model.showRestoreDeletedDialog}
        onOpenChange={(open) => {
          if (model.restoreDeletedMutation.isPending) return;
          model.setShowRestoreDeletedDialog(open);
          if (!open) model.setRestoreReason("");
        }}
        title={
          legacyMissingRecord
            ? t("barcodelookup.recoverMissingBale")
            : recoverRecordOnly
              ? t("barcodelookup.recoverDeletedBale")
              : t("barcodelookup.restoreDeletedBale")
        }
        description={
          <>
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
          </>
        }
        contentClassName="max-w-md"
        contentTestId="dialog-restore-deleted-bale"
        form={form}
        resetValues={() => form.getValues()}
        onSubmit={restore}
        submit={{
          label: recoverRecordOnly ? t("barcodelookup.confirmRecoverRecord") : t("barcodelookup.confirmRestoreStock"),
          pendingLabel: t("barcodelookup.restoring"),
          disabled: (recoverRecordOnly && !model.restoreReason.trim()) || !restoreBaleId || !reconstructionReady,
          testId: "button-confirm-restore-deleted-bale",
        }}
        cancel={{ label: t("barcodelookup.cancel") }}
        pending={model.restoreDeletedMutation.isPending}
        submitKey="none"
        otherErrors="caller"
      >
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
      </FormDialog>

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
              isLoading={model.deleteBaleMutation.isPending && t("barcodelookup.deleting")}
              onClick={() => referenceNumber && model.deleteBaleMutation.mutate(referenceNumber)}
              data-testid="button-confirm-delete-bale"
            >
              {t("barcodelookup.yesDeleteBale")}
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

const recoverySchema = z.object({
  locationId: z.string(),
  weightKg: z.string(),
  totalCost: z.string(),
  stockEntryDate: z.string(),
  confirmedStock: z.boolean(),
});
const NO_EVIDENCE = { locationId: "", weightKg: "", totalCost: "", stockEntryDate: "", confirmedStock: false };

function useBaleRecovery(model: BarcodeLookupModel) {
  const referenceNumber = lookupReferenceNumber(model.referenceResult);
  const legacyMissingRecord = model.referenceResult?.legacyMissingRecord === true;
  const recoverRecordOnly = legacyMissingRecord || model.referenceResult?.baleInfo?.archivedRecord === true;
  const restoreBaleId =
    model.referenceResult?.baleInfo?.id ??
    (legacyMissingRecord ? model.referenceResult?.labelPrint?.productionBaleId : null);
  const { selectedCompany } = useCompany();
  const form = useFormDialogForm(recoverySchema, NO_EVIDENCE);
  const [locationId, setLocationId] = useFormDialogValue(form, "locationId");
  const [weightKg, setWeightKg] = useFormDialogValue(form, "weightKg");
  const [totalCost, setTotalCost] = useFormDialogValue(form, "totalCost");
  const [stockEntryDate, setStockEntryDate] = useFormDialogValue(form, "stockEntryDate");
  const [confirmedStock, setConfirmedStock] = useFormDialogValue(form, "confirmedStock");
  const { data: recoveryLocations = [] } = useQuery<{ id: number; name: string; active?: boolean }[]>({
    queryKey: companyQueryKey(API.locations.list.path, selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id && legacyMissingRecord && model.showRestoreDeletedDialog),
  });
  const labelWeightKg = model.referenceResult?.labelPrint?.approxWeightKg;
  useEffect(() => {
    form.reset({ ...NO_EVIDENCE, weightKg: legacyMissingRecord ? String(labelWeightKg ?? "") : "" });
  }, [referenceNumber, legacyMissingRecord, labelWeightKg, selectedCompany?.id, model.showRestoreDeletedDialog, form]);
  const reconstructionReady =
    !legacyMissingRecord || validStockEvidence(locationId, weightKg, totalCost, stockEntryDate, confirmedStock);
  return {
    form,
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
