// Extracted from ./EditEmployeeBaleRatesSection.tsx
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Plus } from "lucide-react";
import type { EditEmployeeDialogProps } from "./EditEmployeeDialog";
import { BaleRateRow } from "./BaleRateRow";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { Company } from "@/contexts/useCompanySelectionState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog } from "@/i18n/catalog/payroll";

export function BalePercentRatesEditor({
  setEditBalePctRates,
  editBalePctRates,
  allCompanyLocations,
  locations,
  otherCompanies,
  selectedCompany,
}: {
  setEditBalePctRates: Dispatch<SetStateAction<{ locationId: string; pct: string; sourceCompanyId: string }[]>>;
  editBalePctRates: { locationId: string; pct: string; sourceCompanyId: string }[];
  allCompanyLocations: EditEmployeeDialogProps["allCompanyLocations"];
  locations: EditEmployeeDialogProps["locations"];
  otherCompanies: Company[];
  selectedCompany: Company | null;
}) {
  const { t } = useModuleTranslation(payrollCatalog);
  const patchRow = (index: number, change: Partial<(typeof editBalePctRates)[number]>) =>
    setEditBalePctRates((previous) =>
      previous.map((row, rateIndex) => (rateIndex === index ? { ...row, ...change } : row))
    );
  return (
    <div className="rounded-lg border bg-muted/15 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <Label className="text-sm font-semibold">{t("payroll.balesLocation")}</Label>
          <p className="mt-0.5 text-xs text-muted-foreground">{t("payroll.percentageBasedBale")}</p>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() =>
            setEditBalePctRates((previous) => [...previous, { locationId: "", pct: "", sourceCompanyId: "" }])
          }
          data-testid="button-add-bale-pct-rate"
        >
          <Plus className="me-1.5 h-3.5 w-3.5" /> {t("payroll.addLocation")}
        </Button>
      </div>

      <div className="mt-3 space-y-2.5">
        {editBalePctRates.length === 0 && (
          <div className="rounded-md border border-dashed px-3 py-5 text-center text-xs text-muted-foreground">
            {t("payroll.noPercentageBale")}
          </div>
        )}
        {editBalePctRates.map((row, index) => (
          <BaleRateRow
            key={`${row.sourceCompanyId}-${row.locationId}-${index}`}
            scope={{ allCompanyLocations, locations, otherCompanies, selectedCompany }}
            place={row}
            amount={row.pct}
            placeholder="%"
            testName="bale-pct-rate"
            index={index}
            removeLabel={t("payroll.removePercentRate")}
            onPlace={(place) => patchRow(index, place)}
            onAmount={(pct) => patchRow(index, { pct })}
            onRemove={() => setEditBalePctRates((previous) => previous.filter((_, rateIndex) => rateIndex !== index))}
          />
        ))}
      </div>
    </div>
  );
}
