/** Company picker for the Global Ledger account dialog, on the shared design-system Select. */
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { LedgerCompany } from "./useGlobalLedger";

export function GlobalLedgerCompanySelect({
  companies,
  companyId,
  onCompanyChange,
  disabled = false,
}: {
  companies: LedgerCompany[];
  companyId: number;
  onCompanyChange: (companyId: number) => void;
  disabled?: boolean;
}) {
  return (
    <div className="space-y-1 text-sm font-medium">
      <span id="global-ledger-company-label">Company</span>
      <Select value={String(companyId)} disabled={disabled} onValueChange={(value) => onCompanyChange(Number(value))}>
        <SelectTrigger aria-labelledby="global-ledger-company-label" data-testid="select-global-ledger-company">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {companies.map((company) => (
            <SelectItem key={company.id} value={String(company.id)}>
              {company.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
