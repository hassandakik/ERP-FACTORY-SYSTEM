// Extracted from ./BarcodeAdminDialogs.tsx: restoring a deleted bale, recovering its record only,
// or reconstructing a legacy bale whose original row is missing.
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
import type { BarcodeLookupModel } from "./ChangeLinkedProductDialog";

type RecoveryLocation = { id: number; name: string; active?: boolean };

function restoreTarget(model: BarcodeLookupModel) {
  const result = model.referenceResult;
  const legacyMissingRecord = result?.legacyMissingRecord === true;
  return {
    referenceNumber: result?.labelPrint?.referenceNumber,
    legacyMissingRecord,
    recoverRecordOnly: legacyMissingRecord || result?.baleInfo?.archivedRecord === true,
    restoreBaleId: result?.baleInfo?.id ?? (legacyMissingRecord ? result?.labelPrint?.productionBaleId : null),
    labelWeightKg: result?.labelPrint?.approxWeightKg,
  };
}

type ReconstructionFields = {
  locationId: string;
  weightKg: string;
  totalCost: string;
  stockEntryDate: string;
  confirmedStock: boolean;
};
function isReconstructionReady(f: ReconstructionFields) {
  return (
    Number(f.locationId) > 0 &&
    /^\d{1,10}(\.\d{1,3})?$/.test(f.weightKg) &&
    Number(f.weightKg) > 0 &&
    /^\d{1,10}(\.\d{1,7})?$/.test(f.totalCost) &&
    !!f.stockEntryDate &&
    f.confirmedStock
  );
}

function useRestoreDeletedBaleForm(model: BarcodeLookupModel) {
  const target = restoreTarget(model);
  const { referenceNumber, legacyMissingRecord, labelWeightKg } = target;
  const { selectedCompany } = useCompany();
  const [locationId, setLocationId] = useState("");
  const [weightKg, setWeightKg] = useState("");
  const [totalCost, setTotalCost] = useState("");
  const [stockEntryDate, setStockEntryDate] = useState("");
  const [confirmedStock, setConfirmedStock] = useState(false);
  const { data: recoveryLocations = [] } = useQuery<RecoveryLocation[]>({
    queryKey: companyQueryKey("/api/locations", selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id && legacyMissingRecord && model.showRestoreDeletedDialog),
  });
  useEffect(() => {
    setLocationId("");
    setWeightKg(legacyMissingRecord ? String(labelWeightKg ?? "") : "");
    setTotalCost("");
    setStockEntryDate("");
    setConfirmedStock(false);
  }, [referenceNumber, legacyMissingRecord, labelWeightKg, selectedCompany?.id, model.showRestoreDeletedDialog]);
  const fields = { locationId, weightKg, totalCost, stockEntryDate, confirmedStock };
  const reconstructionReady = !legacyMissingRecord || isReconstructionReady(fields);
  return {
    ...target,
    recoveryLocations,
    reconstructionReady,
    fields,
    setters: { setLocationId, setWeightKg, setTotalCost, setStockEntryDate, setConfirmedStock },
  };
}
type RestoreForm = ReturnType<typeof useRestoreDeletedBaleForm>;

function LegacyReconstructionFields({ form }: { form: RestoreForm }) {
  const { locationId, weightKg, totalCost, stockEntryDate, confirmedStock } = form.fields;
  const { setLocationId, setWeightKg, setTotalCost, setStockEntryDate, setConfirmedStock } = form.setters;
  const input = "mt-1 block w-full rounded-md border bg-background p-2";
  return (
    <div className="space-y-3 text-sm">
      <p className="text-muted-foreground">
        The original row is missing. Enter only verified historical details. This reconstructs a deleted record, not an
        additional stock receipt.
      </p>
      <label className="block">
        Original stock location
        <select className={input} value={locationId} onChange={(e) => setLocationId(e.target.value)}>
          <option value="">Select verified location</option>
          {form.recoveryLocations
            .filter((l) => l.active !== false)
            .map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
        </select>
      </label>
      <label className="block">
        Verified weight (kg)
        <input className={input} inputMode="decimal" value={weightKg} onChange={(e) => setWeightKg(e.target.value)} />
      </label>
      <label className="block">
        Original total bale cost (company base currency)
        <input
          className={input}
          inputMode="decimal"
          value={totalCost}
          onChange={(e) => setTotalCost(e.target.value)}
          placeholder="Enter verified cost"
        />
      </label>
      <label className="block">
        Original stock entry date
        <input
          className={input}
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
        I have physically verified this bale and confirmed it is already counted in ERP stock at the selected location.
      </label>
    </div>
  );
}

function RestoreDeletedBaleHeader({ form }: { form: RestoreForm }) {
  const { legacyMissingRecord, recoverRecordOnly, referenceNumber } = form;
  return (
    <DialogHeader>
      <DialogTitle>
        {legacyMissingRecord
          ? "Recover Missing Bale"
          : recoverRecordOnly
            ? "Recover Deleted Bale Record"
            : "Restore Deleted Bale to Stock"}
      </DialogTitle>
      <DialogDescription>
        <span className="block">
          {recoverRecordOnly ? "Recover the deleted record for " : "Restore "}
          <span className="font-mono font-semibold">{referenceNumber}</span>
          {legacyMissingRecord
            ? " using the surviving label and deletion audit."
            : recoverRecordOnly
              ? " from audit history."
              : " to its original location."}
        </span>
        <span className="mt-2 block">
          {recoverRecordOnly
            ? "The bale will remain deleted. No inventory or accounting amounts will change."
            : "The original stock debit will be reversed exactly once when applicable. The deletion record remains in the audit history."}
        </span>
      </DialogDescription>
    </DialogHeader>
  );
}

function RestoreDeletedBaleFooter({ model, form }: { model: BarcodeLookupModel; form: RestoreForm }) {
  const { restoreBaleId, reconstructionReady, recoverRecordOnly, legacyMissingRecord } = form;
  const { locationId, weightKg, totalCost, stockEntryDate } = form.fields;
  const pending = model.restoreDeletedMutation.isPending;
  const confirm = () => {
    const baleId = restoreBaleId;
    if (!baleId || !model.restoreReason.trim() || !reconstructionReady) return;
    model.restoreDeletedMutation.mutate({
      baleId,
      reason: model.restoreReason.trim(),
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
    <DialogFooter className="gap-2 flex-wrap">
      <Button variant="outline" onClick={() => model.setShowRestoreDeletedDialog(false)} disabled={pending}>
        Cancel
      </Button>
      <Button
        disabled={pending || !model.restoreReason.trim() || !restoreBaleId || !reconstructionReady}
        onClick={confirm}
        data-testid="button-confirm-restore-deleted-bale"
      >
        {pending ? "Restoring..." : recoverRecordOnly ? "Confirm Recover Record" : "Confirm Restore to Stock"}
      </Button>
    </DialogFooter>
  );
}

export function RestoreDeletedBaleDialog({ model }: { model: BarcodeLookupModel }) {
  const form = useRestoreDeletedBaleForm(model);
  return (
    <Dialog
      open={model.showRestoreDeletedDialog}
      onOpenChange={(open) => {
        if (model.restoreDeletedMutation.isPending) return;
        model.setShowRestoreDeletedDialog(open);
        if (!open) model.setRestoreReason("");
      }}
    >
      <DialogContent className="max-w-md" data-testid="dialog-restore-deleted-bale">
        <RestoreDeletedBaleHeader form={form} />
        {form.legacyMissingRecord && <LegacyReconstructionFields form={form} />}
        <div className="space-y-2">
          <label htmlFor="bale-restore-reason" className="text-sm font-medium">
            Reason for restoration
          </label>
          <Textarea
            id="bale-restore-reason"
            value={model.restoreReason}
            onChange={(event) => model.setRestoreReason(event.target.value)}
            placeholder="Why is this bale being returned to inventory?"
            maxLength={500}
            data-testid="input-restore-bale-reason"
          />
        </div>
        <RestoreDeletedBaleFooter model={model} form={form} />
      </DialogContent>
    </Dialog>
  );
}
