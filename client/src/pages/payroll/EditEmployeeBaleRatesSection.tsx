// Extracted from ./EditEmployeeDialog.tsx
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { MapPin, Plus } from "lucide-react";
import { SectionTitle } from "./EditEmployeeSectionTitle";
import type { EditEmployeeDialogProps } from "./EditEmployeeDialog";
import { BaleRateRow } from "./BaleRateRow";
import { BalePercentRatesEditor } from "./BalePercentRatesEditor";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog } from "@/i18n/catalog/payroll";

export function EditEmployeeBaleRatesSection({
  setEditBaleRates,
  editBaleRates,
  allCompanyLocations,
  locations,
  otherCompanies,
  selectedCompany,
  setEditBalePctRates,
  editBalePctRates,
}: {
  setEditBaleRates: EditEmployeeDialogProps["setEditBaleRates"];
  editBaleRates: EditEmployeeDialogProps["editBaleRates"];
  allCompanyLocations: EditEmployeeDialogProps["allCompanyLocations"];
  locations: EditEmployeeDialogProps["locations"];
  otherCompanies: EditEmployeeDialogProps["otherCompanies"];
  selectedCompany: EditEmployeeDialogProps["selectedCompany"];
  setEditBalePctRates: EditEmployeeDialogProps["setEditBalePctRates"];
  editBalePctRates: EditEmployeeDialogProps["editBalePctRates"];
}) {
  const { t } = useModuleTranslation(payrollCatalog);
  const patchRow = (index: number, change: Partial<(typeof editBaleRates)[number]>) =>
    setEditBaleRates((previous) =>
      previous.map((row, rateIndex) => (rateIndex === index ? { ...row, ...change } : row))
    );
  return (
    <section className="rounded-xl border bg-card p-5 shadow-xs">
      <LocationBonusRulesSection />

      <div className="mt-5 grid gap-5 xl:grid-cols-2">
        <div className="rounded-lg border bg-muted/15 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <Label className="text-sm font-semibold">{t("payroll.baleBonusRates")}</Label>
              <p className="mt-0.5 text-xs text-muted-foreground">{t("payroll.fixedAmountPerBale")}</p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() =>
                setEditBaleRates((previous) => [...previous, { locationId: "", rate: "", sourceCompanyId: "" }])
              }
              data-testid="button-add-bale-rate"
            >
              <Plus className="me-1.5 h-3.5 w-3.5" /> {t("payroll.addLocation")}
            </Button>
          </div>

          <div className="mt-3 space-y-2.5">
            {editBaleRates.length === 0 && (
              <div className="rounded-md border border-dashed px-3 py-5 text-center text-xs text-muted-foreground">
                {t("payroll.noFixedBaleRates")}
              </div>
            )}
            {editBaleRates.map((row, index) => (
              <BaleRateRow
                key={`${row.sourceCompanyId}-${row.locationId}-${index}`}
                scope={{ allCompanyLocations, locations, otherCompanies, selectedCompany }}
                place={row}
                amount={row.rate}
                placeholder={t("payroll.rateLabel")}
                testName="bale-rate"
                index={index}
                removeLabel={t("payroll.removeBaleRate")}
                onPlace={(place) => patchRow(index, place)}
                onAmount={(rate) => patchRow(index, { rate })}
                onRemove={() => setEditBaleRates((previous) => previous.filter((_, rateIndex) => rateIndex !== index))}
              />
            ))}
          </div>
        </div>

        <BalePercentRatesEditor
          setEditBalePctRates={setEditBalePctRates}
          editBalePctRates={editBalePctRates}
          allCompanyLocations={allCompanyLocations}
          locations={locations}
          otherCompanies={otherCompanies}
          selectedCompany={selectedCompany}
        />
      </div>
    </section>
  );
}

function LocationBonusRulesSection() {
  const { t } = useModuleTranslation(payrollCatalog);
  return (
    <SectionTitle icon={MapPin} title={t("payroll.locationBonusRules")} description={t("payroll.setFixedBaleRates")} />
  );
}
