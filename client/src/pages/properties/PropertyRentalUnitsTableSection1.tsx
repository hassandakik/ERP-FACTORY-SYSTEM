// Extracted from ./PropertyRentalUnitsTable.tsx
import { Checkbox } from "@/components/ui/checkbox";
import type { Unit } from "./property-rental/types";

export function PropertyRentalUnitsTableSection1({
  isPropertiesRental,
  contractedUnits,
  selectedContractIds,
  toggleSelectAll,
  testIdPrefix,
}: {
  isPropertiesRental: boolean;
  contractedUnits: Unit[];
  selectedContractIds: Set<number>;
  toggleSelectAll: () => void;
  testIdPrefix: string;
}) {
  return (
    <thead
      className={
        isPropertiesRental ? "properties-rentals-table-head sticky top-0 z-30" : "bg-muted border-b sticky top-0 z-30"
      }
    >
      <tr>
        <th className="px-3 py-2 w-8" onClick={(e) => e.stopPropagation()}>
          <Checkbox
            checked={contractedUnits.length > 0 && selectedContractIds.size === contractedUnits.length}
            onCheckedChange={toggleSelectAll}
            data-testid={`checkbox-${testIdPrefix}-select-all`}
            aria-label="Select all"
          />
        </th>
        <th className="text-left px-3 py-2 font-semibold">Unit</th>
        <th className="text-left px-3 py-2 font-semibold">Dimensions</th>
        <th className="text-left px-3 py-2 font-semibold">Tenant</th>
        <th className="text-left px-3 py-2 font-semibold">Note</th>
        <th className="text-right px-3 py-2 font-semibold">Monthly Rent</th>
        <th className="text-right px-3 py-2 font-semibold">Guarantee</th>
        <th className="text-right px-3 py-2 font-semibold">{isPropertiesRental ? "Tenant Balance" : "Outstanding"}</th>
        <th className="text-right px-3 py-2 font-semibold text-muted-foreground">Scheduled</th>
        <th className="text-left px-3 py-2 font-semibold text-muted-foreground">Next Billing</th>
        <th className="text-left px-3 py-2 font-semibold">Start</th>
        <th className="px-2 py-2"></th>
      </tr>
    </thead>
  );
}
