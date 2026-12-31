import { hasCompanyRule } from "@shared/companyRules";
import { API } from "@/lib/api/endpoints";
import type { ReconciliationSnapshot } from "../../hooks/rental/useRentalReconciliation";
import type { ClientErrorLike } from "../../lib/clientError";
import type { Dispatch, SetStateAction } from "react";
import type { UseQueryResult, UseMutationResult } from "@tanstack/react-query";
import type { Unit } from "./property-rental/types";
import type { Company } from "../../contexts/useCompanySelectionState";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ErrorState } from "@/components/ui/page-state";
import { propertiesText, PropertiesMessage } from "@/i18n/catalog/properties";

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
        title={propertiesText("properties.deleteUnit", { unitNumber: String(confirmDeleteUnit.unitNumber) })}
        description={
          <>
            <PropertiesMessage
              k="properties.thisWillPermanentlyRemove"
              params={{
                unitNumber: <span className="font-semibold text-foreground">{confirmDeleteUnit.unitNumber}</span>,
              }}
            />
            {confirmDeleteUnit.contract ? (
              <span className="block mt-1 text-destructive font-medium">
                <PropertiesMessage k="properties.thisUnitHasAn" />
              </span>
            ) : (
              <span className="block mt-1">
                <PropertiesMessage k="properties.theUnitIsCurrently" />
              </span>
            )}
          </>
        }
        tone="destructive"
        confirmText={propertiesText("properties.deleteUnit2")}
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
        title={propertiesText("properties.couldNotLoadRental")}
        description={units.length > 0 ? propertiesText("properties.showingTheLastLoaded") : unitsQuery.error?.message}
        actionLabel={propertiesText("properties.retry")}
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
        <PropertiesMessage k="properties.internalErpFactoryLeases" />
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
    apiBase === API.erpRental.path &&
    hasCompanyRule(selectedCompany, "linked_shop_rent") &&
    unitType === "SHOP" &&
    hasRolePermission(currentRole, "system.admin") &&
    units.some((unit) => unit.isShared && [2, 7, 8, 29, 30].includes(unit.contract?.id ?? 0))
  );
}
