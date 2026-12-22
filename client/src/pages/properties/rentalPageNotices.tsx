import type { ReconciliationSnapshot } from "../../hooks/rental/useRentalReconciliation";
import type { ClientErrorLike } from "../../lib/clientError";
import type { Dispatch, SetStateAction } from "react";
import type { UseQueryResult, UseMutationResult } from "@tanstack/react-query";
import type { Unit } from "./property-rental/types";
import type { Company } from "../../contexts/useCompanySelectionState";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ErrorState } from "@/components/ui/page-state";
import { getRentalModulePolicy } from "./config/rentalModulePolicy";

export function renderDeleteDialog(
  confirmDeleteUnit: Unit | null,
  setConfirmDeleteUnitId: Dispatch<SetStateAction<number | null>>,
  deleteUnit: UseMutationResult<Response, ClientErrorLike, number, unknown>,
  testIdPrefix: string
) {
  return (
    confirmDeleteUnit && (
      <ConfirmDialog
        returnFocusOnCancel
        open
        onOpenChange={(open) => !open && setConfirmDeleteUnitId(null)}
        title={`Delete Unit ${confirmDeleteUnit.unitNumber}?`}
        description={
          <>
            This will permanently remove unit{" "}
            <span className="font-semibold text-foreground">{confirmDeleteUnit.unitNumber}</span> from the list.
            {confirmDeleteUnit.contract ? (
              <span className="block mt-1 text-destructive font-medium">
                This unit has an active contract — end it first before deleting.
              </span>
            ) : (
              <span className="block mt-1">The unit is currently vacant and can be safely deleted.</span>
            )}
          </>
        }
        tone="destructive"
        confirmText="Delete Unit"
        loading={deleteUnit.isPending}
        confirmDisabled={!!confirmDeleteUnit.contract}
        confirmButtonTestId={`button-${testIdPrefix}-confirm-delete-submit`}
        data-testid={`dialog-${testIdPrefix}-confirm-delete`}
        onConfirm={async () => {
          await deleteUnit.mutateAsync(confirmDeleteUnit.id);
        }}
      />
    )
  );
}

export function showUnits(unitsQuery: UseQueryResult<Unit[], Error>, units: Unit[]) {
  return unitsQuery.data !== undefined && (!unitsQuery.isError || units.length > 0);
}

export function renderLoadError(unitsQuery: UseQueryResult<Unit[], Error>, units: Unit[]) {
  return (
    unitsQuery.isError && (
      <ErrorState
        title="Could not load rental units"
        description={units.length > 0 ? "Showing the last loaded rental units." : unitsQuery.error?.message}
        actionLabel="Retry"
        onAction={() => void unitsQuery.refetch()}
        actionPending={unitsQuery.isFetching}
      />
    )
  );
}

export function canShowReconciliation(
  currentRole: string,
  showHistoricalPaid: boolean,
  reconciledAccountTotalsReady: boolean,
  snapshot: ReconciliationSnapshot | null
): snapshot is ReconciliationSnapshot {
  return (
    hasRolePermission(currentRole, "system.developer") &&
    showHistoricalPaid &&
    reconciledAccountTotalsReady &&
    !!snapshot
  );
}

export function renderInternalLeaseNotice(isPropertiesRental: boolean, units: Unit[]) {
  return (
    isPropertiesRental &&
    units.some((unit) => unit.isInternalLeaseProjection) && (
      <p className="text-xs text-muted-foreground" data-testid="properties-factory-internal-lease-note">
        Internal ERP/Factory leases appear for reference only. They are excluded from Properties rent and balance
        totals; manage payments and accounting from the originating rental module.
      </p>
    )
  );
}

export function renderErpNotice(
  apiBase: string,
  selectedCompany: Company | null,
  unitType: "WAREHOUSE" | "SHOP",
  currentRole: string,
  units: Unit[]
) {
  return (
    apiBase === getRentalModulePolicy("ERP").apiBase &&
    selectedCompany?.id === 1 &&
    unitType === "SHOP" &&
    hasRolePermission(currentRole, "system.admin") &&
    units.some((unit) => unit.isShared && [2, 7, 8, 29, 30].includes(unit.contract?.id ?? 0))
  );
}
