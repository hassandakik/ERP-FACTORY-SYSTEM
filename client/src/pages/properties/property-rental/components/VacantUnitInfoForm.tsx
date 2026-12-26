import { useSaveAction } from "@/hooks/use-save-action";
import { LabelledInput } from "@/components/ui/labelled-input";
/**
 * VacantUnitInfoForm — extracted sub-component.
 *
 * Extracted from PropertyRentalPage.tsx during the Phase 4 god-file split.
 */
import { useState } from "react";
import { apiRequest } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import type { Unit } from "../types";
import { useApiBase } from "../shared";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { propertyRentalCatalog } from "@/i18n/catalog/property-rental";

export // ──────────────────────────────────────────────────────────
// START CONTRACT (vacant unit)
// ──────────────────────────────────────────────────────────
function VacantUnitInfoForm({ unit, testIdPrefix }: { unit: Unit; testIdPrefix: string }) {
  const { t } = useModuleTranslation(propertyRentalCatalog);
  const apiBase = useApiBase();
  const [unitNumber, setUnitNumber] = useState(unit.unitNumber);
  const [dimensions, setDimensions] = useState(unit.dimensions ?? "");

  const saveUnit = useSaveAction({
    mutationFn: () =>
      apiRequest("PATCH", `${apiBase}/units/${unit.id}`, { unitNumber, dimensions: dimensions || null }),
    invalidate: [[apiBase + "/units"]],
    success: t("property-rental.unitInfoUpdated"),
    errorTitle: t("property-rental.updateFailed"),
  });

  const changed = unitNumber !== unit.unitNumber || dimensions !== (unit.dimensions ?? "");

  return (
    <div className="space-y-4 pt-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <LabelledInput
          label={t("property-rental.unitName")}
          wrapperClassName=""
          value={unitNumber}
          onChange={(e) => setUnitNumber(e.target.value.toUpperCase())}
          data-testid={`input-${testIdPrefix}-vacant-unit-number`}
        />
        <LabelledInput
          label={t("property-rental.dimensions")}
          wrapperClassName=""
          value={dimensions}
          onChange={(e) => setDimensions(e.target.value)}
          placeholder="e.g. 35 X 12"
          data-testid={`input-${testIdPrefix}-vacant-dimensions`}
        />
      </div>
      <div className="flex justify-end">
        <Button
          onClick={() => saveUnit.mutate()}
          disabled={!changed || !unitNumber || saveUnit.isPending}
          data-testid={`button-${testIdPrefix}-save-vacant-unit`}
        >
          {saveUnit.isPending ? t("property-rental.saving") : t("property-rental.save")}
        </Button>
      </div>
    </div>
  );
}
