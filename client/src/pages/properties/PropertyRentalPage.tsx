import {
  renderDeleteDialog,
  showUnits,
  renderLoadError,
  canShowReconciliation,
  renderInternalLeaseNotice,
  renderErpNotice,
} from "./rentalPageNotices";

import { PropertyRentalUnitFiltersBar } from "./PropertyRentalUnitFiltersBar";

import { PageHeader } from "@/components/PageHeader";
import { EmptyState, LoadingState } from "@/components/ui/page-state";
import { RENTAL_SECTION_DEFINITIONS, rentalUnitSection } from "@/pages/properties/config/rentalSections";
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
import { PropertyRentalReconciliationNote } from "./PropertyRentalReconciliationNote";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { propertyRentalCatalog } from "@/i18n/catalog/property-rental";

export default function PropertyRentalPage(props: Props) {
  const { t } = useModuleTranslation(propertyRentalCatalog);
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
    contractTotalsAvailable,
    localCurrencyView,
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
    unitHeaderFilters,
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
    confirmDeleteUnit,
    deleteUnit,
  } = m;

  // One header for every module; the title and icon come from the shared rental sections.
  const section = RENTAL_SECTION_DEFINITIONS[rentalUnitSection(unitType)];
  const SectionIcon = section.icon;
  function buildEmptyState() {
    const unitsEmptyState = (
      <EmptyState
        icon={SectionIcon}
        title={unitType === "WAREHOUSE" ? t("property-rental.noWarehousesYetAdd") : t("property-rental.noShopsYetAdd")}
      />
    );

    const unitsState = isLoading ? (
      <LoadingState title={t("property-rental.loadingUnits")} />
    ) : grouped.length === 0 && unitsQuery.isSuccess ? (
      unitHeaderFilters?.active && units.length > 0 ? (
        <EmptyState icon={SectionIcon} title={t("property-rental.noRentalUnitsMatch")} />
      ) : (
        unitsEmptyState
      )
    ) : null;
    return unitsState;
  }

  const unitsState = buildEmptyState();

  const renderPropertyRentalUnitsTable = () =>
    (unitsState || grouped.length > 0) &&
    (phoneCards ? (
      unitsState || (
        <RentalUnitCards
          landlordView={isPropertiesRental}
          grouped={grouped}
          selectedContractIds={selectedContractIds}
          onToggleSelect={(contractId) => toggleSelect(contractId)}
          onOpenUnit={setOpenUnitId}
          onDeleteUnit={setConfirmDeleteUnitId}
          onRenameGroup={isPropertiesRental ? openRenameGroup : undefined}
          canRenameGroup={(groupUnits) => !!editableUnitInGroup(groupUnits)}
        />
      )
    ) : (
      <PropertyRentalUnitsTable m={m} unitsState={unitsState} />
    ));
  return (
    <ApiBaseCtx.Provider value={apiBase}>
      <div className={pageClassName(isPropertiesRental)} data-testid={`page-${testIdPrefix}`}>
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
          {renderErpNotice(apiBase, selectedCompany, unitType, currentRole, units) && (
            <HadiRentalUnlinkButton
              onComplete={() => {
                setSelectedContractIds(new Set());
                setOpenUnitId(null);
              }}
            />
          )}
        </PageHeader>

        {renderInternalLeaseNotice(isPropertiesRental, units)}
        {!contractTotalsAvailable && (
          <p role="status" className="text-xs text-warning-soft-foreground">
            {t("property-rental.aContractCurrencyOr")}
          </p>
        )}
        {localCurrencyView && (
          <p className="text-xs text-muted-foreground">{t("property-rental.rentalViewingAmountsUse")}</p>
        )}
        {canShowReconciliation(
          currentRole,
          showHistoricalPaid,
          reconciledAccountTotalsReady,
          historyReconciliation
        ) && (
          <PropertyRentalReconciliationNote
            reconciliation={historyReconciliation}
            ledgerUsdMoney={ledgerUsdMoney}
            historicalAccountMismatch={historicalAccountMismatch}
            guaranteeLedgerMismatch={guaranteeLedgerMismatch}
          />
        )}
        {renderLoadError(unitsQuery, units)}

        {showUnits(unitsQuery, units) &&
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
        <PropertyRentalUnitFiltersBar
          filters={unitHeaderFilters}
          count={units.length}
          compact={phoneCards || grouped.length === 0}
        />
        {renderPropertyRentalUnitsTable()}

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
            renameGroup={renameGroup}
          />
        )}

        {/* Confirm delete unit dialog */}
        {renderDeleteDialog(confirmDeleteUnit, setConfirmDeleteUnitId, deleteUnit, testIdPrefix)}
      </div>
    </ApiBaseCtx.Provider>
  );
}

function pageClassName(isPropertiesRental: boolean) {
  return isPropertiesRental ? "properties-rentals-premium space-y-4" : "space-y-4";
}
