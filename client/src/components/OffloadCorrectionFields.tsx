import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { useOffloadDialogModel } from "./OffloadDialogModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { offloadCatalog } from "@/i18n/catalog/offload";

export function OffloadCorrectionFields({ m }: { m: ReturnType<typeof useOffloadDialogModel> }) {
  const { t } = useModuleTranslation(offloadCatalog);
  return (
    <div className="space-y-3 rounded border p-3 text-sm">
      <Label>{t("offload.correctionAction")}</Label>
      <label className="flex gap-2">
        <input
          type="radio"
          name="linked-correction"
          checked={m.correctionAction === "replace"}
          onChange={() => m.setCorrectionAction("replace")}
        />
        {t("offload.editReplaceOffload")}
      </label>
      <label className="flex gap-2">
        <input
          type="radio"
          name="linked-correction"
          checked={m.correctionAction === "reverse"}
          onChange={() => m.setCorrectionAction("reverse")}
        />
        {t("offload.reverseOffloadReturn")}
      </label>
      <label>
        {t("offload.localCharge")}
        <Input
          value={m.localChargeEvidence}
          onChange={(e) => m.setLocalChargeEvidence(e.target.value)}
          placeholder={t("offload.actualRefund")}
          maxLength={2000}
        />
      </label>
      <label className="flex gap-2 items-start">
        <input
          type="checkbox"
          checked={m.confirmedLocalChargeCorrection}
          onChange={(e) => m.setConfirmedLocalChargeCorrection(e.target.checked)}
        />
        {t("offload.iConfirmActualLocal")}
      </label>
    </div>
  );
}
