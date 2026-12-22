import { API } from "@/lib/api/endpoints";
/**
 * UnitActionDialog — extracted sub-component.
 *
 * Extracted from PropertyRentalPage.tsx during the Phase 4 god-file split.
 */
import { useQuery } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { LoadingState } from "@/components/ui/page-state";
import { Plus, DollarSign, UserCog } from "lucide-react";
import type { CashAccount, Unit } from "../types";
import { useApiBase } from "../shared";
import { useCompany } from "@/contexts/CompanyContext";
import { VacantUnitInfoForm } from "./VacantUnitInfoForm";
import { StartContractForm } from "./StartContractForm";
import { PaymentForm } from "./PaymentForm";
import { FormerTenantHistory } from "./FormerTenantHistory";
import { LedgerView } from "./LedgerView";
import { RentalUnitDocuments } from "./RentalUnitDocuments";
import { UnitContractActionTabs, type UnitActionDetail } from "./UnitContractActionTabs";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";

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
      if (!res.ok) throw new Error("Failed to load unit detail");
      return res.json();
    },
  });
}

export // ──────────────────────────────────────────────────────────
// UNIT ACTION DIALOG (4 tabs + ledger)
// ──────────────────────────────────────────────────────────
function UnitActionDialog({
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
            {!contract && <Badge variant="secondary">Vacant</Badge>}
            {unit.isInternalLeaseProjection ? (
              <Badge className="text-xs">
                Internal {unit.sourceModule === "ERP" ? "ERP" : "Factory"} lease · read only
              </Badge>
            ) : isShared ? (
              <Badge className="text-xs">Shared from {unit.ownerCompanyName ?? "another company"}</Badge>
            ) : null}
          </DialogTitle>
        </DialogHeader>

        {isLoading ? (
          <LoadingState className="p-6" />
        ) : !contract ? (
          isShared ? (
            <div className="p-6 text-center text-muted-foreground text-sm">This is a read-only shared unit.</div>
          ) : (
            <Tabs defaultValue="contract" className="w-full">
              <TabsList aria-label="Rental unit actions">
                <TabsTrigger
                  value="info"
                  disabled={!recordChanges.allowed}
                  title={recordChangeReason}
                  data-testid={`tab-${testIdPrefix}-unit-info`}
                >
                  <UserCog className="h-4 w-4 me-1" />
                  Edit Info
                </TabsTrigger>
                <TabsTrigger value="contract" data-testid={`tab-${testIdPrefix}-new-contract`}>
                  <Plus className="h-4 w-4 me-1" />
                  New Contract
                </TabsTrigger>
                <TabsTrigger value="documents" data-testid={`tab-${testIdPrefix}-documents`}>
                  Documents
                </TabsTrigger>
                {showFormerTenants && <TabsTrigger value="former-tenants">Former Tenants</TabsTrigger>}
              </TabsList>
              {showFormerTenants && selectedCompany?.id && (
                <TabsContent value="former-tenants">
                  <FormerTenantHistory
                    key={`${selectedCompany.id}-${unit.id}`}
                    unitId={unit.id}
                    companyId={selectedCompany.id}
                    contracts={detail?.pastContracts}
                  />
                </TabsContent>
              )}
              <TabsContent value="documents">
                <RentalUnitDocuments
                  key={`${selectedCompany?.id}-${apiBase}-${unit.id}`}
                  apiBase={apiBase}
                  unitId={unit.id}
                  companyId={selectedCompany?.id}
                />
              </TabsContent>
              <TabsContent value="info">
                <VacantUnitInfoForm unit={unit} testIdPrefix={testIdPrefix} />
              </TabsContent>
              <TabsContent value="contract">
                <StartContractForm unitId={unit.id} testIdPrefix={testIdPrefix} onClose={onClose} unitType={unitType} />
              </TabsContent>
            </Tabs>
          )
        ) : unit.isInternalLeaseProjection ? (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Reference-only {unit.sourceModule === "ERP" ? "ERP" : "Factory"} lease. Manage rent, payments and
              accounting from {unit.sourceModule === "ERP" ? "ERP" : "Factory"} Rentals.
            </p>
            <LedgerView
              ledger={detail?.ledger ?? []}
              postedPayments={detail?.postedPayments ?? []}
              scheduledPayments={detail?.scheduledPayments ?? []}
              guaranteePayments={detail?.guaranteePayments ?? []}
              contract={contract}
              unitId={unit.id}
              readOnly
            />
          </div>
        ) : isShared ? (
          <Tabs defaultValue={contractTabDefault} className="w-full">
            <TabsList aria-label="Rental unit actions">
              {showPaymentTab && (
                <TabsTrigger value="payment" data-testid={`tab-${testIdPrefix}-payment`}>
                  <DollarSign className="h-4 w-4 me-1" />
                  Payment
                </TabsTrigger>
              )}
              <TabsTrigger value="ledger" data-testid={`tab-${testIdPrefix}-ledger`}>
                Statement
              </TabsTrigger>
            </TabsList>
            {showPaymentTab && (
              <TabsContent value="payment">
                <PaymentForm
                  contract={contract}
                  cashAccounts={cashAccounts}
                  testIdPrefix={testIdPrefix}
                  unitId={unit.id}
                  ledger={detail?.ledger}
                />
              </TabsContent>
            )}
            <TabsContent value="ledger">
              <LedgerView
                ledger={detail?.ledger ?? []}
                postedPayments={detail?.postedPayments ?? []}
                scheduledPayments={detail?.scheduledPayments ?? []}
                guaranteePayments={detail?.guaranteePayments ?? []}
                contract={contract}
                unitId={unit.id}
                readOnly
              />
            </TabsContent>
          </Tabs>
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

// ──────────────────────────────────────────────────────────
// START CONTRACT (vacant unit)
// ──────────────────────────────────────────────────────────
