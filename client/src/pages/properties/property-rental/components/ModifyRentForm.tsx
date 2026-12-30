import { useSaveAction } from "@/hooks/use-save-action";
import { LabelledNumericInput } from "@/components/ui/labelled-input";
/**
 * ModifyRentForm — extracted sub-component.
 *
 * Extracted from PropertyRentalPage.tsx during the Phase 4 god-file split.
 */
import { useState } from "react";
import { apiRequest } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { DialogFooter } from "@/components/ui/dialog";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import type { Contract } from "../types";
import { fmtMoneyCurrency } from "../utils";
import { useApiBase } from "../shared";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { propertyRentalCatalog } from "@/i18n/catalog/property-rental";

export // ──────────────────────────────────────────────────────────
// TAB 2: MODIFY RENT
// ──────────────────────────────────────────────────────────
function ModifyRentForm({
  contract,
  testIdPrefix,
  unitId,
}: {
  contract: Contract;
  testIdPrefix: string;
  unitId: number;
}) {
  const { t } = useModuleTranslation(propertyRentalCatalog);
  const apiBase = useApiBase();
  const [newAmount, setNewAmount] = useState("");
  const [effectiveFrom, setEffectiveFrom] = useState<"current" | "next">("next");

  const modify = useSaveAction({
    mutationFn: () => apiRequest("PATCH", `${apiBase}/contracts/${contract.id}/rent`, { newAmount, effectiveFrom }),
    invalidate: [[apiBase + "/units"], [apiBase + "/units", unitId, "detail"]],
    success: t("property-rental.rentalAmountUpdated"),
    onSaved: () => {
      setNewAmount("");
    },
    errorTitle: t("property-rental.updateFailed"),
  });

  return (
    <div className="space-y-3 pt-3">
      <div className="bg-muted/40 rounded-md p-3 text-sm">
        <span className="text-muted-foreground">{t("property-rental.currentRentalAmount")} </span>
        <span className="font-bold">{fmtMoneyCurrency(contract.rentalAmount, contract.currency)}</span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <LabelledNumericInput
          label={t("property-rental.newRentalAmount", { currency: String(contract.currency || "USD") })}
          wrapperClassName=""
          step="0.01"
          value={newAmount}
          onChange={(e) => setNewAmount(e.target.value)}
          data-testid={`input-${testIdPrefix}-new-rent`}
        />
        <EffectiveFromChoice contractId={contract.id} value={effectiveFrom} onChange={setEffectiveFrom} />
      </div>
      <p className="text-xs text-muted-foreground italic">{t("property-rental.onlyUpdatesFutureMonths")}</p>
      <DialogFooter>
        <Button
          onClick={() => modify.mutate()}
          disabled={!newAmount}
          isLoading={modify.isPending && t("property-rental.saving")}
          data-testid={`button-${testIdPrefix}-save-rent`}
        >
          {t("property-rental.saveNewAmount")}
        </Button>
      </DialogFooter>
    </div>
  );
}

// ──────────────────────────────────────────────────────────
// TAB 3: GUARANTEE TO STATEMENT
// ──────────────────────────────────────────────────────────

function EffectiveFromChoice({
  contractId,
  value,
  onChange,
}: {
  contractId: number;
  value: "current" | "next";
  onChange: (value: "current" | "next") => void;
}) {
  const { t } = useModuleTranslation(propertyRentalCatalog);
  return (
    <div>
      <Label>{t("property-rental.effectiveFrom")}</Label>
      <RadioGroup
        aria-label={t("property-rental.effectiveFrom")}
        value={value}
        onValueChange={(next) => (next === "current" || next === "next") && onChange(next)}
        className="flex gap-4 pt-2"
      >
        <div className="flex items-center gap-1.5">
          <RadioGroupItem value="current" id={`mc-${contractId}`} />
          <Label htmlFor={`mc-${contractId}`} className="font-normal cursor-pointer">
            {t("property-rental.currentMonth")}
          </Label>
        </div>
        <div className="flex items-center gap-1.5">
          <RadioGroupItem value="next" id={`mn-${contractId}`} />
          <Label htmlFor={`mn-${contractId}`} className="font-normal cursor-pointer">
            {t("property-rental.nextMonth")}
          </Label>
        </div>
      </RadioGroup>
    </div>
  );
}
