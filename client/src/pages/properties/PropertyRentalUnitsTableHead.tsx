// Extracted from ./PropertyRentalUnitsTable.tsx
import { Checkbox } from "@/components/ui/checkbox";
import { TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { ReactNode } from "react";
import type { PropertyRentalHeaderField } from "./propertyRentalUnitFilterModel";
import type { Unit } from "./property-rental/types";

export function PropertyRentalUnitsTableHead({
  isPropertiesRental,
  contractedUnits,
  selectedContractIds,
  toggleSelectAll,
  testIdPrefix,
  renderHeader,
}: {
  isPropertiesRental: boolean;
  contractedUnits: Unit[];
  selectedContractIds: Set<number>;
  toggleSelectAll: () => void;
  testIdPrefix: string;
  renderHeader?: (field: PropertyRentalHeaderField, surface: "desktop" | "mobile") => ReactNode;
}) {
  return (
    <TableHeader>
      <TableRow>
        <TableHead className="w-8" onClick={(e) => e.stopPropagation()}>
          <Checkbox
            checked={contractedUnits.length > 0 && selectedContractIds.size === contractedUnits.length}
            onCheckedChange={toggleSelectAll}
            data-testid={`checkbox-${testIdPrefix}-select-all`}
            aria-label={renderHeader ? "Select all displayed rental units" : "Select all"}
          />
        </TableHead>
        <TableHead>{renderHeader?.("unit", "desktop") ?? "Unit"}</TableHead>
        <TableHead>{renderHeader?.("dimensions", "desktop") ?? "Dimensions"}</TableHead>
        <TableHead>{renderHeader?.("tenant", "desktop") ?? "Tenant"}</TableHead>
        <TableHead>Note</TableHead>
        <TableHead className="text-end">Monthly Rent</TableHead>
        <TableHead className="text-end">Guarantee</TableHead>
        <TableHead className="text-end">{isPropertiesRental ? "Tenant Balance" : "Outstanding"}</TableHead>
        {!isPropertiesRental && <TableHead className="text-end">Prepaid Credit</TableHead>}
        <TableHead className="text-end">Scheduled</TableHead>
        <TableHead>Next Billing</TableHead>
        <TableHead>Start</TableHead>
        <TableHead className="text-end">Actions</TableHead>
      </TableRow>
    </TableHeader>
  );
}
