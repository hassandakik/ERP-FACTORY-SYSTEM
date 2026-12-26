// Extracted from ./UnitActionDialog.tsx
import { queryClient } from "@/lib/queryClient";
import { TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DollarSign, FileEdit, Send, XCircle, UserCog } from "lucide-react";
import type { CashAccount, Contract, Unit } from "../types";
import { PaymentForm } from "./PaymentForm";
import { ModifyRentForm } from "./ModifyRentForm";
import { GuaranteeForm } from "./GuaranteeForm";
import { EndContractForm } from "./EndContractForm";
import { EditInfoForm } from "./EditInfoForm";
import { FormerTenantHistory } from "./FormerTenantHistory";
import { LedgerView } from "./LedgerView";
import { RentalUnitDocuments } from "./RentalUnitDocuments";
import type { UnitActionDetail } from "./UnitContractActionTabs";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { propertyRentalCatalog } from "@/i18n/catalog/property-rental";

export type UnitContractActionTabsProps = {
  unit: Unit;
  contract: Contract;
  detail: UnitActionDetail | undefined;
  cashAccounts: CashAccount[];
  onClose: () => void;
  unitType: "WAREHOUSE" | "SHOP";
  testIdPrefix: string;
  apiBase: string;
  companyId: number | undefined;
  showPaymentTab: boolean;
  showFormerTenants?: boolean;
  contractTabDefault: string;
  recordChangesAllowed: boolean;
  recordChangeReason: string | undefined;
};

/** Scrollable trigger row for the contract action tabs. */
export function UnitContractActionTabList({
  testIdPrefix,
  showPaymentTab,
  showFormerTenants,
  recordChangesAllowed,
  recordChangeReason,
}: Pick<
  UnitContractActionTabsProps,
  "testIdPrefix" | "showPaymentTab" | "showFormerTenants" | "recordChangesAllowed" | "recordChangeReason"
>) {
  const { t } = useModuleTranslation(propertyRentalCatalog);
  return (
    <TabsList aria-label={t("property-rental.rentalUnitActions")}>
      {showPaymentTab && (
        <TabsTrigger value="payment" data-testid={`tab-${testIdPrefix}-payment`}>
          <DollarSign className="h-4 w-4 me-1" />
          {t("property-rental.payment")}
        </TabsTrigger>
      )}
      <TabsTrigger value="ledger" data-testid={`tab-${testIdPrefix}-ledger`}>
        {t("property-rental.statement")}
      </TabsTrigger>
      <TabsTrigger
        value="edit"
        disabled={!recordChangesAllowed}
        title={recordChangeReason}
        data-testid={`tab-${testIdPrefix}-edit`}
      >
        <UserCog className="h-4 w-4 me-1" />
        {t("property-rental.editInfo")}
      </TabsTrigger>
      <TabsTrigger
        value="modify"
        disabled={!recordChangesAllowed}
        title={recordChangeReason}
        data-testid={`tab-${testIdPrefix}-modify`}
      >
        <FileEdit className="h-4 w-4 me-1" />
        {t("property-rental.modifyRent")}
      </TabsTrigger>
      <TabsTrigger
        value="guarantee"
        disabled={!recordChangesAllowed}
        title={recordChangeReason}
        data-testid={`tab-${testIdPrefix}-guarantee`}
      >
        <Send className="h-4 w-4 me-1" />
        {t("property-rental.guarantee")}
      </TabsTrigger>
      <TabsTrigger
        value="end"
        disabled={!recordChangesAllowed}
        title={recordChangeReason}
        data-testid={`tab-${testIdPrefix}-end`}
      >
        <XCircle className="h-4 w-4 me-1" />
        {t("property-rental.endContract")}
      </TabsTrigger>
      <TabsTrigger value="documents" data-testid={`tab-${testIdPrefix}-documents`}>
        {t("property-rental.documents")}
      </TabsTrigger>
      {showFormerTenants && <TabsTrigger value="former-tenants">{t("property-rental.formerTenants")}</TabsTrigger>}
    </TabsList>
  );
}

/** Payment, statement and documents panels of the contract action tabs. */
export function UnitContractStatementPanels({
  unit,
  contract,
  detail,
  cashAccounts,
  testIdPrefix,
  apiBase,
  companyId,
  showPaymentTab,
  showFormerTenants,
  recordChangesAllowed,
}: UnitContractActionTabsProps) {
  return (
    <>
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
          readOnly={!recordChangesAllowed}
          onNoteUpdated={voidAsync(() =>
            queryClient.invalidateQueries({ queryKey: [apiBase + "/units", unit.id, "detail"] })
          )}
        />
      </TabsContent>
      {showFormerTenants && companyId && (
        <TabsContent value="former-tenants">
          <FormerTenantHistory
            key={`${companyId}-${unit.id}`}
            unitId={unit.id}
            companyId={companyId}
            contracts={detail?.pastContracts}
          />
        </TabsContent>
      )}
      <TabsContent value="documents">
        <RentalUnitDocuments
          key={`${companyId}-${apiBase}-${unit.id}`}
          apiBase={apiBase}
          unitId={unit.id}
          companyId={companyId}
        />
      </TabsContent>
    </>
  );
}

/** Edit-info, modify-rent, guarantee and end-contract panels of the contract action tabs. */
export function UnitContractChangePanels({
  unit,
  contract,
  detail,
  cashAccounts,
  onClose,
  unitType,
  testIdPrefix,
}: UnitContractActionTabsProps) {
  return (
    <>
      <TabsContent value="edit">
        <EditInfoForm
          contract={contract}
          testIdPrefix={testIdPrefix}
          unitId={unit.id}
          unit={unit}
          unitType={unitType}
        />
      </TabsContent>
      <TabsContent value="modify">
        <ModifyRentForm contract={contract} testIdPrefix={testIdPrefix} unitId={unit.id} />
      </TabsContent>
      <TabsContent value="guarantee">
        <GuaranteeForm
          contract={contract}
          cashAccounts={cashAccounts}
          testIdPrefix={testIdPrefix}
          unitId={unit.id}
          payments={detail?.postedPayments ?? []}
        />
      </TabsContent>
      <TabsContent value="end">
        <EndContractForm
          contract={contract}
          cashAccounts={cashAccounts}
          testIdPrefix={testIdPrefix}
          onClose={onClose}
          unitId={unit.id}
        />
      </TabsContent>
    </>
  );
}
