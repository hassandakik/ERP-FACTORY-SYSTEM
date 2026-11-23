// Extracted from ./PropertyRentalUnitsTable.tsx
import { MapPin, Building2, Pencil } from "lucide-react";
import type { Unit } from "./property-rental/types";

export function PropertyRentalUnitsTableSection2({
  isFactoryShopTable,
  isPropertiesRental,
  p,
  group,
  groupUnits,
  editableUnitInGroup,
  openRenameGroup,
  testIdPrefix,
  gIdx,
}: {
  isFactoryShopTable: boolean;
  isPropertiesRental: boolean;
  p: { headerBg: string; headerText: string; r: number; g: number; b: number };
  group: string;
  groupUnits: Unit[];
  editableUnitInGroup: (groupUnits: Unit[]) => Unit | undefined;
  openRenameGroup: (name: string, groupUnits: Unit[]) => void;
  testIdPrefix: string;
  gIdx: number;
}) {
  return (
    <tr
      className={
        isFactoryShopTable
          ? "factory-rentals-location-row"
          : isPropertiesRental
            ? "properties-rentals-group-row"
            : "border-t"
      }
    >
      <td
        colSpan={12}
        className={
          isFactoryShopTable
            ? "factory-rentals-location-cell"
            : isPropertiesRental
              ? "properties-rentals-group-cell px-4 py-3 text-xs font-bold uppercase tracking-wider"
              : "px-3 py-1.5 text-xs font-bold uppercase tracking-widest text-center"
        }
        style={
          isFactoryShopTable || isPropertiesRental ? undefined : { backgroundColor: p.headerBg, color: p.headerText }
        }
      >
        {isFactoryShopTable ? (
          <div
            className="factory-rentals-location-bar"
            style={{ background: `linear-gradient(110deg, ${p.headerBg}, ${p.headerBg}df)` }}
          >
            <MapPin className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{group}</span>
            <span className="factory-rentals-location-count">
              {groupUnits.length} {groupUnits.length === 1 ? "unit" : "units"}
            </span>
          </div>
        ) : (
          <span className="inline-flex items-center gap-2">
            {isPropertiesRental && <Building2 className="h-4 w-4" aria-hidden="true" />}
            <span>{group}</span>
            {isPropertiesRental && editableUnitInGroup(groupUnits) && (
              <button
                type="button"
                className="inline-flex h-6 w-6 items-center justify-center rounded hover:bg-white/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
                onClick={(e) => {
                  e.stopPropagation();
                  openRenameGroup(group, groupUnits);
                }}
                title={`Rename ${group}`}
                aria-label={`Rename location group ${group}`}
                data-testid={`button-${testIdPrefix}-rename-group-${gIdx}`}
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
            )}
          </span>
        )}
      </td>
    </tr>
  );
}
