// Extracted from ./FactoryWorkerAdvancesPanelCardSectionCardContent.tsx
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import { useFactoryWorkerAdvancesPanelState } from "./useFactoryWorkerAdvancesPanelState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog } from "@/i18n/catalog/factory-staff";

export function WorkerAdvanceInputFields({
  advanceDate,
  setAdvanceDate,
  advanceAmount,
  setAdvanceAmount,
  advanceNotes,
  setAdvanceNotes,
}: Pick<
  ReturnType<typeof useFactoryWorkerAdvancesPanelState>,
  "advanceDate" | "setAdvanceDate" | "advanceAmount" | "setAdvanceAmount" | "advanceNotes" | "setAdvanceNotes"
>) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  return (
    <div className="flex items-center gap-3 flex-wrap">
      <div className="space-y-1">
        <Label className="text-xs" htmlFor="new-advance-date">
          {t("factory-staff.date2")}
        </Label>
        <Input
          id="new-advance-date"
          type="date"
          value={advanceDate}
          onChange={(e) => setAdvanceDate(e.target.value)}
          className="w-40"
          data-testid="input-new-advance-date"
        />
      </div>
      <div className="space-y-1">
        <Label className="text-xs" htmlFor="new-advance-amount">
          {t("factory-staff.amount2")}
        </Label>
        <NumericInput
          id="new-advance-amount"
          min="0"
          step="0.01"
          placeholder="0.00"
          value={advanceAmount}
          onChange={(e) => setAdvanceAmount(e.target.value)}
          className="w-32"
          data-testid="input-new-advance-amount"
        />
      </div>
      <div className="space-y-1">
        <Label className="text-xs" htmlFor="new-advance-notes">
          {t("factory-staff.notes")}
        </Label>
        <Input
          id="new-advance-notes"
          placeholder={t("factory-staff.optional2")}
          value={advanceNotes}
          onChange={(e) => setAdvanceNotes(e.target.value)}
          className="w-40"
          data-testid="input-new-advance-notes"
        />
      </div>
    </div>
  );
}
