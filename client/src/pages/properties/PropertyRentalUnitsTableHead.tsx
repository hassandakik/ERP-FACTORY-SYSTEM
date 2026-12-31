// Extracted from ./PropertyRentalUnitsTable.tsx
import { Checkbox } from "@/components/ui/checkbox";
import { TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { ReactNode } from "react";
import type { PropertyRentalHeaderField } from "./propertyRentalUnitFilterModel";
import type { Unit } from "./property-rental/types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { propertyRentalCatalog } from "@/i18n/catalog/property-rental";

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
  const { t } = useModuleTranslation(propertyRentalCatalog);
  return (
    <TableHeader>
      <TableRow>
        <TableHead className="w-8" onClick={(e) => e.stopPropagation()}>
          <Checkbox
            checked={contractedUnits.length > 0 && selectedContractIds.size === contractedUnits.length}
            onCheckedChange={toggleSelectAll}
            data-testid={`checkbox-${testIdPrefix}-select-all`}
            aria-label={renderHeader ? t("property-rental.selectAllDisplayedRental") : t("property-rental.selectAll")}
          />
        </TableHead>
        <TableHead>{renderHeader?.("unit", "desktop") ?? t("property-rental.unit2")}</TableHead>
        <TableHead>{renderHeader?.("dimensions", "desktop") ?? t("property-rental.dimensions")}</TableHead>
        <TableHead>{renderHeader?.("tenant", "desktop") ?? t("property-rental.tenant")}</TableHead>
        <TableHead>{t("property-rental.note")}</TableHead>
        <TableHead className="text-end">{t("property-rental.monthlyRent")}</TableHead>
        <TableHead className="text-end">{t("property-rental.guarantee")}</TableHead>
        <TableHead className="text-end">
          {isPropertiesRental ? t("property-rental.tenantBalance") : t("property-rental.outstanding2")}
        </TableHead>
        {!isPropertiesRental && <TableHead className="text-end">{t("property-rental.prepaidCredit")}</TableHead>}
        <TableHead className="text-end">{t("property-rental.scheduled")}</TableHead>
        <TableHead>{t("property-rental.nextPaymentDue")}</TableHead>
        <TableHead>{t("property-rental.start")}</TableHead>
        <TableHead className="text-end">{t("property-rental.actions")}</TableHead>
      </TableRow>
    </TableHeader>
  );
}
