// Extracted from ./PropertyRentalPage.tsx: the units table.
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import type { PropertyRentalPageState } from "./usePropertyRentalPageState";
import { PropertyRentalGroupHeader } from "./PropertyRentalGroupHeader";
import { useRentalDisplayMoney } from "./property-rental/rentalDisplayCurrency";
import {
  canManageUnit,
  rentalDateColumns,
  rentalMoneyColumns,
  rentalTenantColumns,
  unitColumn,
  UnitRowActions,
  type RentalLine,
  type RentalUnit,
} from "./propertyRentalUnitColumns";
import { rentalGroupSizes } from "./propertyRentalUnitFilterModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { propertyRentalCatalog, type propertyRentalText } from "@/i18n/catalog/property-rental";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";

type Translate = typeof propertyRentalText;

const isSelected = (m: PropertyRentalPageState, u: RentalUnit) =>
  !!u.contract && m.selectedContractIds.has(u.contract.id);

function selectColumn(m: PropertyRentalPageState, t: Translate) {
  const { unitHeaderFilters, contractedUnits, selectedContractIds, toggleSelectAll, testIdPrefix, toggleSelect } = m;
  return unitColumn({
    id: "select",
    header: (
      <Checkbox
        checked={contractedUnits.length > 0 && selectedContractIds.size === contractedUnits.length}
        onCheckedChange={toggleSelectAll}
        data-testid={`checkbox-${testIdPrefix}-select-all`}
        aria-label={
          unitHeaderFilters?.render ? t("property-rental.selectAllDisplayedRental") : t("property-rental.selectAll")
        }
      />
    ),
    label: t("property-rental.selectAll"),
    width: "2rem",
    phone: "actions",
    cellProps: () => ({ onClick: (event) => event.stopPropagation() }),
    cell: (u) =>
      u.contract &&
      canManageUnit(u) && (
        <Checkbox
          checked={isSelected(m, u)}
          onCheckedChange={() => u.contract && toggleSelect(u.contract.id)}
          data-testid={`checkbox-unit-${u.id}`}
          aria-label={t("property-rental.select", { unitNumber: String(u.unitNumber) })}
        />
      ),
  });
}

/** The unit number; a group row puts its heading across the whole table instead. */
function unitNumberColumn(m: PropertyRentalPageState, t: Translate): DataTableColumn<RentalLine> {
  const { showGroupUnitCount, isPropertiesRental, units, unitHeaderFilters } = m;
  const groupSizes = showGroupUnitCount && unitHeaderFilters?.active ? rentalGroupSizes(units) : null;
  const columnCount = isPropertiesRental ? 12 : 13;
  return {
    id: "unit",
    header: t("property-rental.unit2"),
    headerMenu: unitHeaderFilters?.render("unit", "desktop"),
    phone: "title",
    cellProps: (line) => (line.kind === "group" ? { colSpan: columnCount } : {}),
    className: (line) => (line.kind === "group" ? "bg-muted font-semibold" : "font-semibold"),
    cell: (line) =>
      line.kind === "unit" ? (
        line.u.unitNumber
      ) : (
        <PropertyRentalGroupHeader
          group={line.group}
          count={showGroupUnitCount ? line.units.length : undefined}
          total={groupSizes?.get(line.group)}
          onRename={
            isPropertiesRental && m.editableUnitInGroup(line.units)
              ? () => m.openRenameGroup(line.group, line.units)
              : undefined
          }
          renameTestId={`button-${m.testIdPrefix}-rename-group-${line.index}`}
        />
      ),
  };
}

export function PropertyRentalUnitsTable({
  m,
  unitsState,
}: {
  m: PropertyRentalPageState;
  unitsState: React.ReactNode;
}) {
  const { t } = useModuleTranslation(propertyRentalCatalog);
  const formatMoney = useRentalDisplayMoney();
  const { isPropertiesRental, grouped, unitHeaderFilters, setOpenUnitId, setConfirmDeleteUnitId } = m;

  if (unitsState) {
    return (
      <Card>
        <CardContent className="p-0">{unitsState}</CardContent>
      </Card>
    );
  }

  const lines = grouped.flatMap(([group, groupUnits], index): RentalLine[] => [
    { kind: "group", group, units: groupUnits, index },
    ...groupUnits.map((u) => ({ kind: "unit" as const, u })),
  ]);
  return (
    <DataTable
      rows={lines}
      rowKey={(line) => (line.kind === "unit" ? line.u.id : `group-${line.group}`)}
      emptyMessage=""
      minimumWidth="64rem"
      scrollLabel={t("property-rental.rentalUnits")}
      rowProps={(line) =>
        line.kind === "unit"
          ? {
              className: "cursor-pointer",
              "data-state": isSelected(m, line.u) ? "selected" : undefined,
              onClick: () => setOpenUnitId(line.u.id),
              "data-testid": `row-unit-${line.u.id}`,
            }
          : {}
      }
      columns={[
        selectColumn(m, t),
        unitNumberColumn(m, t),
        unitColumn({
          id: "dimensions",
          header: t("property-rental.dimensions"),
          headerMenu: unitHeaderFilters?.render("dimensions", "desktop"),
          className: "whitespace-nowrap text-muted-foreground",
          cell: (u) =>
            u.dimensions ? <span className="font-medium text-foreground">{u.dimensions}</span> : u.size || "—",
        }),
        ...rentalTenantColumns(unitHeaderFilters?.render("tenant", "desktop")),
        ...rentalMoneyColumns(isPropertiesRental, formatMoney),
        ...rentalDateColumns(),
        unitColumn({
          id: "actions",
          header: t("property-rental.actions"),
          align: "end",
          phone: "actions",
          cellProps: () => ({ onClick: (event) => event.stopPropagation() }),
          cell: (u) => <UnitRowActions {...{ u, setOpenUnitId, setConfirmDeleteUnitId }} />,
        }),
      ]}
    />
  );
}
