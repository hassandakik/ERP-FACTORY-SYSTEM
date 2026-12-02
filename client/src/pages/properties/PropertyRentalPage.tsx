import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { PageHeader } from "@/components/PageHeader";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import { RENTAL_SECTION_DEFINITIONS, rentalUnitSection } from "@/properties/config/rentalSections";
import "./property-rental/propertiesRentalsPremium.css";

import type { Props } from "./property-rental/types";
import { ApiBaseCtx } from "./property-rental/shared";
import { HadiRentalUnlinkButton } from "./property-rental/components/HadiRentalUnlinkButton";
import { CreateUnitDialog } from "./property-rental/components/CreateUnitDialog";
import { UnitActionDialog } from "./property-rental/components/UnitActionDialog";
import { BulkPaymentDialog } from "./property-rental/components/BulkPaymentDialog";
import { RentalUnitCards } from "./property-rental/components/RentalUnitCards";
import { PaymentsReconciliation } from "./property-rental/components/PaymentsReconciliation";
import { usePropertyRentalPageState } from "./usePropertyRentalPageState";
import { PropertyRentalUnitsTable } from "./PropertyRentalUnitsTable";
import { PropertyRentalMobileSummary } from "./PropertyRentalMobileSummary";
import { PropertyRentalStatCards } from "./PropertyRentalStatCards";
import { RenameLocationGroupDialog } from "./RenameLocationGroupDialog";

export default function PropertyRentalPage(props: Props) {
  const m = usePropertyRentalPageState(props);
  const {
    unitType,
    apiBase,
    isPropertiesRental,
    testIdPrefix,
    showHistoricalPaid,
    historicalPayments,
    selectedCompany,
    historicalLoading,
    historicalError,
    setHistoryReconciliation,
    headerSubtitle,
    headerActionsForWidth,
    units,
    unitsQuery,
    contractTotalsAreUsd,
    currentRole,
    reconciledAccountTotalsReady,
    ledgerUsdMoney,
    historyReconciliation,
    historicalAccountMismatch,
    guaranteeLedgerMismatch,
    phoneCards,
    summaryMoney,
    totals,
    guaranteeValue,
    usesRentExpensePaidBasis,
    paidLabel,
    paidValue,
    summaryPaid,
    isLoading,
    grouped,
    selectedContractIds,
    toggleSelect,
    setOpenUnitId,
    setConfirmDeleteUnitId,
    openRenameGroup,
    editableUnitInGroup,
    bulkPayOpen,
    selectedUnits,
    cashAccounts,
    setBulkPayOpen,
    setSelectedContractIds,
    openUnit,
    createUnitOpen,
    setCreateUnitOpen,
    renameGroup,
    renameLocationGroup,
    setRenameGroup,
    newGroupName,
    setNewGroupName,
    confirmDeleteUnit,
    deleteUnit,
  } = m;

  // One header for every module; the title and icon come from the shared rental sections.
  const section = RENTAL_SECTION_DEFINITIONS[rentalUnitSection(unitType)];
  const SectionIcon = section.icon;
  const unitsEmptyState = (
    <EmptyState
      icon={SectionIcon}
      title={
        unitType === "WAREHOUSE"
          ? "No warehouses yet. Add your first unit above."
          : "No shops yet. Add your first unit above."
      }
    />
  );

  const unitsState = isLoading ? (
    <LoadingState title="Loading units…" />
  ) : grouped.length === 0 && unitsQuery.isSuccess ? (
    unitsEmptyState
  ) : null;

  return (
    <ApiBaseCtx.Provider value={apiBase}>
      <div
        className={isPropertiesRental ? "properties-rentals-premium space-y-4" : "space-y-4"}
        data-testid={`page-${testIdPrefix}`}
      >
        {showHistoricalPaid && (
          <PaymentsReconciliation
            payments={historicalPayments}
            companyId={selectedCompany?.id}
            isLoading={historicalLoading}
            isError={historicalError}
            onReconciliationChange={setHistoryReconciliation}
          />
        )}
        <PageHeader
          title={section.title}
          subtitle={headerSubtitle}
          icon={<SectionIcon className="h-6 w-6 text-primary" aria-hidden="true" />}
        >
          {headerActionsForWidth}
          {apiBase === "/api/erp/rental" &&
            selectedCompany?.id === 1 &&
            unitType === "SHOP" &&
            (currentRole === "Admin" || currentRole === "Developer") &&
            units.some((unit) => unit.isShared && [2, 7, 8, 29, 30].includes(unit.contract?.id ?? 0)) && (
              <HadiRentalUnlinkButton
                onComplete={() => {
                  setSelectedContractIds(new Set());
                  setOpenUnitId(null);
                }}
              />
            )}
        </PageHeader>

        {isPropertiesRental && units.some((unit) => unit.isInternalLeaseProjection) && (
          <p className="text-xs text-muted-foreground" data-testid="properties-factory-internal-lease-note">
            Internal ERP/Factory leases appear for reference only. They are excluded from Properties rent and balance
            totals; manage payments and accounting from the originating rental module.
          </p>
        )}
        {!contractTotalsAreUsd && (
          <p role="status" className="text-xs text-amber-600 dark:text-amber-400">
            Contract currencies are not all verified as USD. Contract-based overview totals are withheld rather than
            silently reported in USD. Individual contracts and ledger balances remain unchanged.
          </p>
        )}
        {currentRole === "Developer" && showHistoricalPaid && reconciledAccountTotalsReady && (
          <p className="text-xs text-muted-foreground" data-testid="properties-rent-account-balance-explanation">
            Combined account balances:{" "}
            <span className="font-semibold tabular-nums">
              {ledgerUsdMoney(historyReconciliation!.accountSum! / 100)}
            </span>{" "}
            (historical rent withdrawal through 26 Oct 2026; current ALI cash, Properties cashbox if present, and tenant
            deposits). These are account balances, not unique rent receipts.
            {historyReconciliation!.guaranteeCashOverlap != null && historyReconciliation!.guaranteeCashOverlap > 0 && (
              <>
                {" "}
                Guarantee cash of {ledgerUsdMoney(historyReconciliation!.guaranteeCashOverlap / 100)} appears in both a
                cash account and the deposit liability; these are not unique receipts.
              </>
            )}
            {(historicalAccountMismatch || guaranteeLedgerMismatch) && (
              <span className="block text-amber-600 dark:text-amber-400" role="status">
                {historicalAccountMismatch && " Payments history does not reconcile to the account balances."}
                {guaranteeLedgerMismatch && " Unit guarantee balances differ from the Tenant Deposits ledger."} No
                accounting entries have been changed.
              </span>
            )}
          </p>
        )}
        {unitsQuery.isError && (
          <ErrorState
            title="Could not load rental units"
            description={units.length > 0 ? "Showing the last loaded rental units." : unitsQuery.error?.message}
            actionLabel="Retry"
            onAction={() => void unitsQuery.refetch()}
            actionPending={unitsQuery.isFetching}
          />
        )}

        {unitsQuery.data !== undefined &&
          (!unitsQuery.isError || units.length > 0) &&
          (phoneCards ? (
            <PropertyRentalMobileSummary
              isPropertiesRental={isPropertiesRental}
              testIdPrefix={testIdPrefix}
              units={units}
              summaryMoney={summaryMoney}
              totals={totals}
              guaranteeValue={guaranteeValue}
              usesRentExpensePaidBasis={usesRentExpensePaidBasis}
              paidLabel={paidLabel}
              paidValue={paidValue}
            />
          ) : (
            /* Summary tiles: six equal tiles; the former Outstanding/Credit pair overflowed its card at
             tablet widths. */
            <PropertyRentalStatCards
              isPropertiesRental={isPropertiesRental}
              testIdPrefix={testIdPrefix}
              units={units}
              summaryMoney={summaryMoney}
              totals={totals}
              guaranteeValue={guaranteeValue}
              paidLabel={paidLabel}
              summaryPaid={summaryPaid}
              paidValue={paidValue}
              usesRentExpensePaidBasis={usesRentExpensePaidBasis}
            />
          ))}

        {(unitsState || grouped.length > 0) &&
          (phoneCards ? (
            unitsState || (
              <RentalUnitCards
                landlordView={isPropertiesRental}
                grouped={grouped}
                selectedContractIds={selectedContractIds}
                onToggleSelect={(contractId) =>
                  toggleSelect(contractId, { stopPropagation: () => {} } as React.MouseEvent<Element, MouseEvent>)
                }
                onOpenUnit={setOpenUnitId}
                onDeleteUnit={setConfirmDeleteUnitId}
                onRenameGroup={isPropertiesRental ? openRenameGroup : undefined}
                canRenameGroup={(groupUnits) => !!editableUnitInGroup(groupUnits)}
              />
            )
          ) : (
            <PropertyRentalUnitsTable m={m} unitsState={unitsState} />
          ))}

        {bulkPayOpen && selectedUnits.length > 0 && (
          <BulkPaymentDialog
            units={selectedUnits}
            cashAccounts={cashAccounts}
            testIdPrefix={testIdPrefix}
            onClose={() => setBulkPayOpen(false)}
            onSuccess={() => setSelectedContractIds(new Set())}
          />
        )}

        {openUnit && (
          <UnitActionDialog
            unit={openUnit}
            cashAccounts={cashAccounts}
            onClose={() => setOpenUnitId(null)}
            unitType={unitType}
            testIdPrefix={testIdPrefix}
          />
        )}

        {createUnitOpen && (
          <CreateUnitDialog unitType={unitType} onClose={() => setCreateUnitOpen(false)} testIdPrefix={testIdPrefix} />
        )}

        {renameGroup && (
          <RenameLocationGroupDialog
            renameLocationGroup={renameLocationGroup}
            setRenameGroup={setRenameGroup}
            testIdPrefix={testIdPrefix}
            newGroupName={newGroupName}
            setNewGroupName={setNewGroupName}
            renameGroup={renameGroup}
          />
        )}

        {/* Confirm delete unit dialog */}
        {confirmDeleteUnit && (
          <Dialog open onOpenChange={(o) => !o && setConfirmDeleteUnitId(null)}>
            <DialogContent data-testid={`dialog-${testIdPrefix}-confirm-delete`}>
              <DialogHeader>
                <DialogTitle>Delete Unit {confirmDeleteUnit.unitNumber}?</DialogTitle>
              </DialogHeader>
              <p className="text-sm text-muted-foreground">
                This will permanently remove unit{" "}
                <span className="font-semibold text-foreground">{confirmDeleteUnit.unitNumber}</span> from the list.
                {confirmDeleteUnit.contract ? (
                  <span className="block mt-1 text-destructive font-medium">
                    This unit has an active contract — end it first before deleting.
                  </span>
                ) : (
                  <span className="block mt-1">The unit is currently vacant and can be safely deleted.</span>
                )}
              </p>
              <DialogFooter>
                <Button variant="outline" onClick={() => setConfirmDeleteUnitId(null)}>
                  Cancel
                </Button>
                <Button
                  variant="destructive"
                  onClick={() => deleteUnit.mutate(confirmDeleteUnit.id)}
                  disabled={deleteUnit.isPending || !!confirmDeleteUnit.contract}
                  data-testid={`button-${testIdPrefix}-confirm-delete-submit`}
                >
                  {deleteUnit.isPending ? "Deleting…" : "Delete Unit"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        )}
      </div>
    </ApiBaseCtx.Provider>
  );
}
