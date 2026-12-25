import { AlertCircle } from "lucide-react";
import { NumericInput } from "@/components/ui/numeric-input";
import { SelectGroup, SelectItem, SelectLabel } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import type { PayrollCompanyLocation, PayrollLocation } from "./payrollContracts";
import { encodeLocationOption } from "./payrollUtils";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog } from "@/i18n/catalog/payroll";

/**
 * Selling locations by company. The company is part of each value so sales are
 * read from the company that actually sells at the location, not from whoever
 * owns the location row.
 */
export function SellingLocationOptions({
  locations,
  allCompanyLocations,
}: {
  locations: PayrollLocation[];
  allCompanyLocations: PayrollCompanyLocation[];
}) {
  const { t } = useModuleTranslation(payrollCatalog);
  return (
    <>
      <SelectGroup>
        <SelectLabel>{t("payroll.companyLabel")}</SelectLabel>
        {locations.map((loc) => (
          <SelectItem key={loc.id} value={encodeLocationOption(loc.id, loc.companyId)}>
            {loc.name}
          </SelectItem>
        ))}
      </SelectGroup>
      {allCompanyLocations.length > 0 && (
        <SelectGroup>
          <SelectLabel>{t("payroll.otherCompanies")}</SelectLabel>
          {allCompanyLocations.map((loc) => (
            <SelectItem key={`oc-${loc.companyId}-${loc.id}`} value={encodeLocationOption(loc.id, loc.companyId)}>
              {loc.name} ({loc.companyName})
            </SelectItem>
          ))}
        </SelectGroup>
      )}
    </>
  );
}

/** What one worker is paid in this run; a negative amount is flagged. */
export function PayAmountInput({
  amount,
  onAmount,
  name,
  className,
  testId,
}: {
  amount: string | undefined;
  onAmount: (amount: string) => void;
  name: string;
  className: string;
  testId: string;
}) {
  const { t } = useModuleTranslation(payrollCatalog);
  const negative = parseFloat(amount || "0") < 0;
  return (
    <div className="flex items-center gap-1.5">
      <NumericInput
        step="0.01"
        value={amount || "0"}
        onChange={(event) => onAmount(event.target.value)}
        className={cn("w-28 text-end font-mono", className, negative && "border-destructive")}
        aria-label={t("payroll.payAmount", { name: String(name) })}
        data-testid={testId}
      />
      {negative && <AlertCircle className="h-3.5 w-3.5 shrink-0 text-destructive" />}
    </div>
  );
}
