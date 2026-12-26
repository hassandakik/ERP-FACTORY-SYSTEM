// Extracted from ./PropertyRentalPage.tsx: the units table.
import { Fragment } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody } from "@/components/ui/table";
import type { PropertyRentalPageState } from "./usePropertyRentalPageState";
import { PropertyRentalUnitsTableHead } from "./PropertyRentalUnitsTableHead";
import { PropertyRentalGroupHeaderRow } from "./PropertyRentalGroupHeaderRow";
import { PropertyRentalUnitRow } from "./PropertyRentalUnitRow";
import { rentalGroupSizes } from "./propertyRentalUnitFilterModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { propertyRentalCatalog } from "@/i18n/catalog/property-rental";

export function PropertyRentalUnitsTable({
  m,
  unitsState,
}: {
  m: PropertyRentalPageState;
  unitsState: React.ReactNode;
}) {
  const { t } = useModuleTranslation(propertyRentalCatalog);
  const {
    showGroupUnitCount,
    isPropertiesRental,
    grouped,
    units,
    unitHeaderFilters,
    contractedUnits,
    selectedContractIds,
    toggleSelectAll,
    testIdPrefix,
    editableUnitInGroup,
    openRenameGroup,
    setOpenUnitId,
    toggleSelect,
    setConfirmDeleteUnitId,
  } = m;

  const groupSizes = showGroupUnitCount && unitHeaderFilters?.active ? rentalGroupSizes(units) : null;
  if (unitsState) {
    return (
      <Card>
        <CardContent className="p-0">{unitsState}</CardContent>
      </Card>
    );
  }

  return (
    <Table mobileLayout="cards" minimumWidth="64rem" scrollLabel={t("property-rental.rentalUnits")}>
      <PropertyRentalUnitsTableHead
        isPropertiesRental={isPropertiesRental}
        contractedUnits={contractedUnits}
        selectedContractIds={selectedContractIds}
        toggleSelectAll={toggleSelectAll}
        testIdPrefix={testIdPrefix}
        renderHeader={unitHeaderFilters?.render}
      />
      <TableBody>
        {grouped.map(([group, groupUnits], gIdx) => (
          <Fragment key={group}>
            <PropertyRentalGroupHeaderRow
              group={group}
              count={showGroupUnitCount ? groupUnits.length : undefined}
              total={groupSizes?.get(group)}
              columnCount={isPropertiesRental ? 12 : 13}
              onRename={
                isPropertiesRental && editableUnitInGroup(groupUnits)
                  ? () => openRenameGroup(group, groupUnits)
                  : undefined
              }
              renameTestId={`button-${testIdPrefix}-rename-group-${gIdx}`}
            />
            {groupUnits.map((u) => (
              <PropertyRentalUnitRow
                key={u.id}
                u={u}
                isPropertiesRental={isPropertiesRental}
                selectedContractIds={selectedContractIds}
                toggleSelect={toggleSelect}
                setOpenUnitId={setOpenUnitId}
                setConfirmDeleteUnitId={setConfirmDeleteUnitId}
              />
            ))}
          </Fragment>
        ))}
      </TableBody>
    </Table>
  );
}
