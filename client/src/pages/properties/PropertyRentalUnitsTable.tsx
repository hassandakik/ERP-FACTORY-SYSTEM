// Extracted from ./PropertyRentalPage.tsx: the units table.
import { Fragment } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ChevronRight, Trash2, Building2, CalendarDays } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { format } from "date-fns";
import { fmtMoneyCurrency } from "./property-rental/utils";
import { NoteCell } from "./property-rental/components/NoteCell";
import type { PropertyRentalPageState } from "./usePropertyRentalPageState";
import { PropertyRentalUnitsTableSection1 } from "./PropertyRentalUnitsTableSection1";
import { PropertyRentalUnitsTableSection2 } from "./PropertyRentalUnitsTableSection2";
import { PropertyRentalUnitsTableSection3 } from "./PropertyRentalUnitsTableSection3";
import { PropertyRentalUnitsTableSection4 } from "./PropertyRentalUnitsTableSection4";

export function PropertyRentalUnitsTable({
  m,
  unitsLoadingState,
  unitsEmptyState,
}: {
  m: PropertyRentalPageState;
  unitsLoadingState: React.ReactNode;
  unitsEmptyState: React.ReactNode;
}) {
  const {
    isFactoryShopTable,
    isPropertiesRental,
    isLoading,
    grouped,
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
  return (
    <Card
      className={
        isFactoryShopTable
          ? "factory-rentals-table-shell"
          : isPropertiesRental
            ? "properties-rentals-table-shell"
            : undefined
      }
    >
      <CardContent className={isFactoryShopTable ? "p-2 sm:p-3" : isPropertiesRental ? "p-2 sm:p-4" : "p-0"}>
        <div data-horizontal-scroll="true" className="overflow-x-auto">
          {isLoading ? (
            unitsLoadingState
          ) : grouped.length === 0 ? (
            unitsEmptyState
          ) : (
            <table
              className={
                isFactoryShopTable
                  ? "factory-rentals-table w-full text-sm"
                  : isPropertiesRental
                    ? "properties-rentals-data-table w-full min-w-[1170px] text-sm"
                    : "w-full text-sm"
              }
            >
              <PropertyRentalUnitsTableSection1
                isPropertiesRental={isPropertiesRental}
                contractedUnits={contractedUnits}
                selectedContractIds={selectedContractIds}
                toggleSelectAll={toggleSelectAll}
                testIdPrefix={testIdPrefix}
              />
              <tbody>
                {grouped.map(([group, groupUnits], gIdx) => {
                  const GROUP_PALETTE = [
                    { headerBg: "#1d4ed8", headerText: "#fff", r: 29, g: 78, b: 216 },
                    { headerBg: "#047857", headerText: "#fff", r: 4, g: 120, b: 87 },
                    { headerBg: "#7c3aed", headerText: "#fff", r: 124, g: 58, b: 237 },
                    { headerBg: "#b45309", headerText: "#fff", r: 180, g: 83, b: 9 },
                    { headerBg: "#be123c", headerText: "#fff", r: 190, g: 18, b: 60 },
                    { headerBg: "#0e7490", headerText: "#fff", r: 14, g: 116, b: 144 },
                    { headerBg: "#c2410c", headerText: "#fff", r: 194, g: 65, b: 12 },
                    { headerBg: "#4d7c0f", headerText: "#fff", r: 77, g: 124, b: 15 },
                  ];
                  const p = GROUP_PALETTE[gIdx % GROUP_PALETTE.length];
                  const rowBgEven = `rgba(${p.r},${p.g},${p.b},0.06)`;
                  const rowBgOdd = `rgba(${p.r},${p.g},${p.b},0.12)`;
                  const unitNumBg = `rgba(${p.r},${p.g},${p.b},0.18)`;
                  const unitNumColor = p.headerBg;
                  return (
                    <Fragment key={group}>
                      <PropertyRentalUnitsTableSection2
                        key={`grp-${group}`}
                        isFactoryShopTable={isFactoryShopTable}
                        isPropertiesRental={isPropertiesRental}
                        p={p}
                        group={group}
                        groupUnits={groupUnits}
                        editableUnitInGroup={editableUnitInGroup}
                        openRenameGroup={openRenameGroup}
                        testIdPrefix={testIdPrefix}
                        gIdx={gIdx}
                      />
                      {groupUnits.map((u, uIdx) => (
                        <tr
                          key={u.id}
                          className={
                            isFactoryShopTable
                              ? `factory-rentals-unit-row cursor-pointer${u.contract && selectedContractIds.has(u.contract.id) ? " factory-rentals-unit-row-selected" : ""}`
                              : isPropertiesRental
                                ? "properties-rentals-unit-row cursor-pointer transition-colors"
                                : "border-t cursor-pointer transition-colors"
                          }
                          style={
                            isFactoryShopTable
                              ? ({ "--factory-rentals-rgb": `${p.r}, ${p.g}, ${p.b}` } as React.CSSProperties)
                              : isPropertiesRental
                                ? undefined
                                : { backgroundColor: uIdx % 2 === 0 ? rowBgEven : rowBgOdd }
                          }
                          onMouseEnter={(e) => {
                            if (!isFactoryShopTable && !isPropertiesRental)
                              e.currentTarget.style.filter = "brightness(0.93)";
                          }}
                          onMouseLeave={(e) => {
                            if (!isFactoryShopTable && !isPropertiesRental) e.currentTarget.style.filter = "";
                          }}
                          onClick={() => setOpenUnitId(u.id)}
                          data-testid={`row-unit-${u.id}`}
                        >
                          <td className="px-3 py-2 w-8" onClick={(e) => e.stopPropagation()}>
                            {u.contract && !u.isShared && !u.isInternalLeaseProjection && (
                              <Checkbox
                                checked={selectedContractIds.has(u.contract.id)}
                                onCheckedChange={() =>
                                  toggleSelect(u.contract!.id, { stopPropagation: () => {} } as React.MouseEvent<
                                    Element,
                                    MouseEvent
                                  >)
                                }
                                onClick={(e) => e.stopPropagation()}
                                data-testid={`checkbox-unit-${u.id}`}
                                aria-label={`Select ${u.unitNumber}`}
                              />
                            )}
                          </td>
                          <td
                            className={isFactoryShopTable ? "px-3 py-2" : "px-3 py-2 font-mono text-xs font-bold"}
                            style={
                              isFactoryShopTable || isPropertiesRental
                                ? undefined
                                : { backgroundColor: unitNumBg, color: unitNumColor }
                            }
                          >
                            {isFactoryShopTable || isPropertiesRental ? (
                              <span
                                className={
                                  isPropertiesRental ? "properties-rentals-unit-pill" : "factory-rentals-unit-pill"
                                }
                                style={
                                  isFactoryShopTable
                                    ? { color: p.headerBg, backgroundColor: `rgba(${p.r},${p.g},${p.b},0.15)` }
                                    : undefined
                                }
                              >
                                <Building2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                {u.unitNumber}
                              </span>
                            ) : (
                              u.unitNumber
                            )}
                          </td>
                          <td className="px-3 py-2 text-xs text-muted-foreground whitespace-nowrap">
                            {u.dimensions ? (
                              <span className="font-medium text-foreground">{u.dimensions}</span>
                            ) : u.size ? (
                              <span>{u.size}</span>
                            ) : (
                              <span>—</span>
                            )}
                          </td>
                          <PropertyRentalUnitsTableSection3 u={u} isFactoryShopTable={isFactoryShopTable} />
                          <td className="px-3 py-2">
                            {u.contract ? (
                              u.isInternalLeaseProjection ? (
                                <span className="text-xs text-muted-foreground">{u.contract.notes || "—"}</span>
                              ) : (
                                <NoteCell contractId={u.contract.id} note={u.contract.notes} testId={`unit-${u.id}`} />
                              )
                            ) : (
                              <span className="text-xs text-muted-foreground">—</span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums">
                            <span className={isPropertiesRental ? "properties-rentals-money-pill" : undefined}>
                              {u.contract ? fmtMoneyCurrency(u.contract.rentalAmount, u.contract.currency) : "—"}
                            </span>
                          </td>
                          <PropertyRentalUnitsTableSection4
                            u={u}
                            isPropertiesRental={isPropertiesRental}
                            isFactoryShopTable={isFactoryShopTable}
                          />
                          <td
                            className={`px-3 py-2 text-right tabular-nums font-semibold ${(u.outstanding ?? 0) > 0 ? (isPropertiesRental ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400") : (u.prepaidCredit ?? 0) > 0 ? (isPropertiesRental ? "text-red-600 dark:text-red-400" : "text-green-600 dark:text-green-400") : "text-muted-foreground"}`}
                          >
                            <span
                              className={
                                isFactoryShopTable
                                  ? "factory-rentals-money-pill"
                                  : isPropertiesRental
                                    ? "properties-rentals-money-pill"
                                    : undefined
                              }
                            >
                              {u.outstanding !== null
                                ? fmtMoneyCurrency(
                                    (u.outstanding ?? 0) > 0
                                      ? u.outstanding!
                                      : (u as { prepaidCredit: 0 }).prepaidCredit > 0
                                        ? u.prepaidCredit
                                        : 0,
                                    u.contract?.currency
                                  )
                                : "—"}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums text-muted-foreground text-xs">
                            {(u as { scheduledAmount: 0 }).scheduledAmount > 0
                              ? fmtMoneyCurrency(u.scheduledAmount, u.contract?.currency)
                              : "—"}
                          </td>
                          <td className="px-3 py-2 text-xs text-muted-foreground whitespace-nowrap">
                            <span className={isPropertiesRental ? "properties-rentals-date" : "factory-rentals-date"}>
                              {(isFactoryShopTable || isPropertiesRental) && (
                                <CalendarDays className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              )}
                              {u.nextBillingDate ? format(new Date(u.nextBillingDate + "T00:00:00Z"), "dd MMM") : "—"}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-xs text-muted-foreground">
                            <span className={isPropertiesRental ? "properties-rentals-date" : "factory-rentals-date"}>
                              {(isFactoryShopTable || isPropertiesRental) && (
                                <CalendarDays className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              )}
                              {u.contract ? format(new Date(u.contract.startDate), "dd MMM yyyy") : "—"}
                            </span>
                          </td>
                          <td className="px-2 py-2 text-right" onClick={(e) => e.stopPropagation()}>
                            <div className="flex items-center justify-end gap-1">
                              {!u.isShared && !u.isInternalLeaseProjection && (
                                <Button
                                  size="icon"
                                  variant="ghost"
                                  className="text-muted-foreground hover:text-destructive"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setConfirmDeleteUnitId(u.id);
                                  }}
                                  data-testid={`button-delete-unit-${u.id}`}
                                >
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              )}
                              <ChevronRight className="h-4 w-4 text-muted-foreground" />
                            </div>
                          </td>
                        </tr>
                      ))}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
