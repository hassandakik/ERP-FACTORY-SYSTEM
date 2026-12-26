import { API } from "@/lib/api/endpoints";
/**
 * UnitActionDialog — extracted sub-component.
 *
 * Extracted from PropertyRentalPage.tsx during the Phase 4 god-file split.
 */
import { useQuery } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { LoadingState } from "@/components/ui/page-state";
import type { CashAccount, Unit } from "../types";
import { useApiBase } from "../shared";
import { useCompany } from "@/contexts/CompanyContext";
import { InternalLeaseReference, SharedUnitTabs } from "./SharedUnitTabs";
import { VacantUnitActionTabs } from "./VacantUnitActionTabs";
import { UnitContractActionTabs, type UnitActionDetail } from "./UnitContractActionTabs";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { propertyRentalCatalog, propertyRentalText } from "@/i18n/catalog/property-rental";

function useUnitDetail(unit: Unit, apiBase: string, companyId: number | undefined) {
  // Source-module references can read their original contract when the same
  // company is active; a cross-company projection remains read-only.
  const referenceBase =
    unit.sourceModule === "ERP" ? "/api/erp/rental" : unit.sourceModule === "FACTORY" ? "/api/factory/rental" : apiBase;
  const detailApiBase = unit.isInternalLeaseProjection ? referenceBase : apiBase;
  const canReadSourceDetail =
    !unit.isInternalLeaseProjection || (unit.sourceCompanyId === companyId && Boolean(unit.sourceModule));
  return useQuery<UnitActionDetail>({
    queryKey: [detailApiBase + "/units", unit.id, "detail", companyId],
    enabled: canReadSourceDetail,
    queryFn: async () => {
      const res = await fetch(`${detailApiBase}/units/${unit.id}/detail`, { credentials: "include" });
      if (!res.ok) throw new Error(propertyRentalText("property-rental.failedToLoadUnit"));
      return res.json();
    },
  });
}

/** Everything that can be done with one rental unit, according to who rents and who owns it. */
export function UnitActionDialog({
  unit,
  cashAccounts,
  onClose,
  unitType,
  testIdPrefix,
}: {
  unit: Unit;
  cashAccounts: CashAccount[];
  onClose: () => void;
  unitType: "WAREHOUSE" | "SHOP";
  testIdPrefix: string;
}) {
  const { t, tNode } = useModuleTranslation(propertyRentalCatalog);
  const apiBase = useApiBase();
  const { selectedCompany } = useCompany();
  // View Only and Create Only roles cannot change an existing unit or contract.
  // Create Only may start a contract on a vacant unit but cannot record payments.
  const recordChanges = useExistingRecordChangeAccess();
  const recordChangeReason = recordChanges.reason ?? undefined;
  const showPaymentTab = !recordChanges.isCreateOnly;
  const contractTabDefault = showPaymentTab ? "payment" : "ledger";
  const { data: detail, isLoading } = useUnitDetail(unit, apiBase, selectedCompany?.id);
  const contract = detail ? detail.contract : unit.contract;
  const isShared = unit.isShared || detail?.isShared;
  const showFormerTenants =
    apiBase === API.properties.rental.path && !!selectedCompany?.id && !isShared && !unit.isInternalLeaseProjection;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto" data-testid={`dialog-${testIdPrefix}-actions`}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 flex-wrap">
            <Badge variant="outline">{unit.unitNumber}</Badge>
            {contract && <span className="text-base font-normal text-muted-foreground">— {contract.tenantName}</span>}
            {!contract && <Badge variant="secondary">{t("property-rental.vacant")}</Badge>}
            {unit.isInternalLeaseProjection ? (
              <Badge className="text-xs">
                {tNode("property-rental.internalLeaseReadOnly", {
                  value: unit.sourceModule === "ERP" ? "ERP" : t("property-rental.factory"),
                })}
              </Badge>
            ) : isShared ? (
              <Badge className="text-xs">
                {tNode("property-rental.sharedFrom", {
                  ownerCompanyName: unit.ownerCompanyName ?? t("property-rental.anotherCompany"),
                })}
              </Badge>
            ) : null}
          </DialogTitle>
        </DialogHeader>

        {isLoading ? (
          <LoadingState className="p-6" />
        ) : !contract ? (
          isShared ? (
            <div className="p-6 text-center text-muted-foreground text-sm">{t("property-rental.thisIsARead")}</div>
          ) : (
            <VacantUnitActionTabs
              unit={unit}
              detail={detail}
              apiBase={apiBase}
              companyId={selectedCompany?.id}
              unitType={unitType}
              testIdPrefix={testIdPrefix}
              showFormerTenants={showFormerTenants}
              recordChangesAllowed={recordChanges.allowed}
              recordChangeReason={recordChangeReason}
              onClose={onClose}
            />
          )
        ) : unit.isInternalLeaseProjection ? (
          <InternalLeaseReference unit={unit} contract={contract} detail={detail} />
        ) : isShared ? (
          <SharedUnitTabs
            unit={unit}
            contract={contract}
            detail={detail}
            cashAccounts={cashAccounts}
            testIdPrefix={testIdPrefix}
            showPaymentTab={showPaymentTab}
            contractTabDefault={contractTabDefault}
          />
        ) : (
          <UnitContractActionTabs
            unit={unit}
            contract={contract}
            detail={detail}
            cashAccounts={cashAccounts}
            onClose={onClose}
            unitType={unitType}
            testIdPrefix={testIdPrefix}
            apiBase={apiBase}
            companyId={selectedCompany?.id}
            showPaymentTab={showPaymentTab}
            showFormerTenants={showFormerTenants}
            contractTabDefault={contractTabDefault}
            recordChangesAllowed={recordChanges.allowed}
            recordChangeReason={recordChangeReason}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
