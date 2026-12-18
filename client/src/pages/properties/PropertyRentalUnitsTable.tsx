import { rentPaid } from "./property-rental/paidStatus";
// Extracted from ./PropertyRentalPage.tsx: the units table.
import { Fragment } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ChevronRight, Trash2 } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableRow } from "@/components/ui/table";
import { format } from "date-fns";
import { useRentalDisplayMoney } from "./property-rental/rentalDisplayCurrency";
import { NoteCell } from "./property-rental/components/NoteCell";
import type { PropertyRentalPageState } from "./usePropertyRentalPageState";
import { PropertyRentalUnitsTableHead } from "./PropertyRentalUnitsTableHead";
import { PropertyRentalGroupHeaderRow } from "./PropertyRentalGroupHeaderRow";
import { PropertyRentalTenantCell } from "./PropertyRentalTenantCell";
import { PropertyRentalGuaranteeCell } from "./PropertyRentalGuaranteeCell";
import { rentalGroupSizes } from "./propertyRentalUnitFilterModel";

export function PropertyRentalUnitsTable({
  m,
  unitsState,
}: {
  m: PropertyRentalPageState;
  unitsState: React.ReactNode;
}) {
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

  const fmtMoneyCurrency = useRentalDisplayMoney();
  const groupSizes = showGroupUnitCount && unitHeaderFilters?.active ? rentalGroupSizes(units) : null;
  if (unitsState) {
    return (
      <Card>
        <CardContent className="p-0">{unitsState}</CardContent>
      </Card>
    );
  }

  return (
    <Table mobileLayout="cards" minimumWidth="64rem" scrollLabel="Rental units">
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
            {groupUnits.map((u) => {
              const contract = u.contract;
              const resolveUnitActions = () => {
                const canManageUnit = !u.isShared && !u.isInternalLeaseProjection;
                const selected = contract && selectedContractIds.has(contract.id);
                const outstanding = u.outstanding ?? 0;
                return { outstanding, selected, canManageUnit };
              };
              const { outstanding, selected, canManageUnit } = resolveUnitActions();
              const prepaid = u.prepaidCredit ?? 0;
              const balanceClass = getBalanceClass(outstanding, isPropertiesRental, prepaid);
              const renderNoteCell = () => contract && !u.isInternalLeaseProjection ? (
                      <NoteCell contractId={contract.id} note={contract.notes} testId={`unit-${u.id}`} />
                    ) : (
                      <span className="text-muted-foreground">{contract?.notes || "—"}</span>
                    );
              const renderTableCell = () => <TableCell className={`text-end tabular-nums font-semibold ${balanceClass}`}>
                    {!isPropertiesRental && rentPaid(u) && (
                      <span className="block text-xs text-success-soft-foreground">Paid</span>
                    )}
                    {u.outstanding !== null
                      ? fmtMoneyCurrency(
                          renderRentalBalance(isPropertiesRental, outstanding, prepaid),
                          contract?.currency
                        )
                      : "—"}
                  </TableCell>;
              return (
                <TableRow
                  key={u.id}
                  className="cursor-pointer"
                  data-state={selected ? "selected" : undefined}
                  onClick={() => setOpenUnitId(u.id)}
                  data-testid={`row-unit-${u.id}`}
                >
                  <TableCell className="w-8" onClick={(e) => e.stopPropagation()}>
                    {contract && canManageUnit && (
                      <Checkbox
                        checked={selectedContractIds.has(contract.id)}
                        onCheckedChange={() => toggleSelect(contract.id)}
                        data-testid={`checkbox-unit-${u.id}`}
                        aria-label={`Select ${u.unitNumber}`}
                      />
                    )}
                  </TableCell>
                  <TableCell className="font-semibold">{u.unitNumber}</TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground">
                    {u.dimensions ? <span className="font-medium text-foreground">{u.dimensions}</span> : u.size || "—"}
                  </TableCell>
                  <PropertyRentalTenantCell u={u} />
                  <TableCell>
                    {renderNoteCell()}
                  </TableCell>
                  <TableCell className="text-end tabular-nums">
                    {contract ? fmtMoneyCurrency(contract.rentalAmount, contract.currency) : "—"}
                  </TableCell>
                  <PropertyRentalGuaranteeCell u={u} isPropertiesRental={isPropertiesRental} />
                  {renderTableCell()}
                  {!isPropertiesRental && (
                    <TableCell
                      className={`text-end tabular-nums ${prepaid > 0 ? "text-success-soft-foreground" : "text-muted-foreground"}`}
                    >
                      {contract ? fmtMoneyCurrency(Math.max(prepaid, 0), contract.currency) : "—"}
                    </TableCell>
                  )}
                  <TableCell className="text-end tabular-nums text-muted-foreground">
                    {(u.scheduledAmount ?? 0) > 0 ? fmtMoneyCurrency(u.scheduledAmount, contract?.currency) : "—"}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground">
                    {u.nextBillingDate ? format(new Date(u.nextBillingDate + "T00:00:00Z"), "dd MMM") : "—"}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground">
                    {contract ? format(new Date(contract.startDate), "dd MMM yyyy") : "—"}
                  </TableCell>
                  <TableCell className="text-end" onClick={(e) => e.stopPropagation()}>
                    <div className="flex items-center justify-end gap-1">
                      {canManageUnit && (
                        <Button
                          size="icon"
                          variant="ghost"
                          className="text-muted-foreground hover:text-destructive"
                          aria-label={`Delete ${u.unitNumber}`}
                          onClick={() => setConfirmDeleteUnitId(u.id)}
                          data-testid={`button-delete-unit-${u.id}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      )}
                      <Button
                        size="icon"
                        variant="ghost"
                        className="text-muted-foreground"
                        aria-label={`Manage ${u.unitNumber}`}
                        onClick={() => setOpenUnitId(u.id)}
                      >
                        <ChevronRight className="h-4 w-4 rtl:-scale-x-100" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </Fragment>
        ))}
      </TableBody>
    </Table>
  );
}

function getBalanceClass(outstanding: number, isPropertiesRental: boolean, prepaid: number) {
  return outstanding > 0
    ? isPropertiesRental
      ? "text-success-soft-foreground"
      : "text-destructive-soft-foreground"
    : prepaid > 0 && isPropertiesRental
      ? "text-destructive-soft-foreground"
      : "text-muted-foreground";
}

function renderRentalBalance(isPropertiesRental: boolean, outstanding: number, prepaid: number) {
  return isPropertiesRental && outstanding <= 0 ? Math.max(prepaid, 0) : outstanding;
}
