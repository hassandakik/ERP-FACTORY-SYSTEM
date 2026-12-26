import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NumericInput } from "@/components/ui/numeric-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { EditEmployeeDialogProps } from "./EditEmployeeDetailsFields";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog } from "@/i18n/catalog/payroll";

export type BaleRateScope = Pick<
  EditEmployeeDialogProps,
  "allCompanyLocations" | "locations" | "otherCompanies" | "selectedCompany"
>;
type RatePlace = { locationId: string; sourceCompanyId: string };

interface BaleRateRowProps {
  scope: BaleRateScope;
  place: RatePlace;
  amount: string;
  placeholder: string;
  /** "bale-rate" or "bale-pct-rate", plus the row number. */
  testName: string;
  index: number;
  removeLabel: string;
  onPlace: (place: Partial<RatePlace>) => void;
  onAmount: (amount: string) => void;
  onRemove: () => void;
}

/** Which company's sales the rate reads. Changing it clears the location, which belongs to one company. */
function RateCompany({ scope, place, testName, index, onPlace }: BaleRateRowProps) {
  const { t } = useModuleTranslation(payrollCatalog);
  const { otherCompanies, selectedCompany } = scope;
  if (otherCompanies.length === 0) {
    return (
      <div className="flex h-9 min-w-0 items-center truncate rounded-md border bg-background px-3 text-xs text-muted-foreground">
        {selectedCompany?.name || t("payroll.company")}
      </div>
    );
  }
  return (
    <Select
      value={place.sourceCompanyId || "__current__"}
      onValueChange={(value) => onPlace({ sourceCompanyId: value === "__current__" ? "" : value, locationId: "" })}
    >
      <SelectTrigger
        className="h-9 min-w-0 text-xs"
        aria-label={t("payroll.company")}
        data-testid={`select-${testName}-company-${index}`}
      >
        <SelectValue placeholder={selectedCompany?.name || t("payroll.company")} />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="__current__">{selectedCompany?.name || t("payroll.thisCompany")}</SelectItem>
        {otherCompanies.map((company) => (
          <SelectItem key={company.id} value={String(company.id)}>
            {company.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** One location's bale bonus: whose sales, which location, how much. */
export function BaleRateRow(props: BaleRateRowProps) {
  const { t } = useModuleTranslation(payrollCatalog);
  const { scope, place, amount, placeholder, testName, index, removeLabel, onPlace, onAmount, onRemove } = props;
  const locations = place.sourceCompanyId
    ? scope.allCompanyLocations.filter((location) => String(location.companyId) === place.sourceCompanyId)
    : scope.locations;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_100px_36px] gap-2">
      <RateCompany {...props} />
      <Select value={place.locationId} onValueChange={(locationId) => onPlace({ locationId })}>
        <SelectTrigger
          className="h-9 min-w-0"
          aria-label={t("payroll.location")}
          data-testid={`select-${testName}-location-${index}`}
        >
          <SelectValue placeholder={t("payroll.location")} />
        </SelectTrigger>
        <SelectContent>
          {locations.map((location) => (
            <SelectItem key={location.id} value={String(location.id)}>
              {location.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <NumericInput
        min="0"
        step="0.01"
        placeholder={placeholder}
        className="h-9 text-end"
        value={amount}
        onChange={(event) => onAmount(event.target.value)}
        data-testid={`input-${testName}-${index}`}
      />
      <Button
        type="button"
        size="icon"
        variant="ghost"
        className="h-9 w-9 text-muted-foreground hover:text-destructive"
        onClick={onRemove}
        aria-label={removeLabel}
        data-testid={`button-remove-${testName}-${index}`}
      >
        <X className="h-4 w-4" />
      </Button>
    </div>
  );
}
