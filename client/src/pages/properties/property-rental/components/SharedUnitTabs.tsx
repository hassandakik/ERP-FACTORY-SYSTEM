import { DollarSign } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { CashAccount, Contract, Unit } from "../types";
import { LedgerView } from "./LedgerView";
import { PaymentForm } from "./PaymentForm";
import type { UnitActionDetail } from "./UnitContractActionTabs";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { propertyRentalCatalog } from "@/i18n/catalog/property-rental";

interface UnitStatementProps {
  unit: Unit;
  contract: Contract;
  detail: UnitActionDetail | undefined;
}

/** The contract's statement without any way to change it. */
function ReadOnlyUnitStatement({ unit, contract, detail }: UnitStatementProps) {
  return (
    <LedgerView
      ledger={detail?.ledger ?? []}
      postedPayments={detail?.postedPayments ?? []}
      scheduledPayments={detail?.scheduledPayments ?? []}
      guaranteePayments={detail?.guaranteePayments ?? []}
      contract={contract}
      unitId={unit.id}
      readOnly
    />
  );
}

/** A lease that another module or company of the group manages: shown for reference only. */
export function InternalLeaseReference({ unit, contract, detail }: UnitStatementProps) {
  const { t, tNode } = useModuleTranslation(propertyRentalCatalog);
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        {tNode("property-rental.referenceOnlyLeaseManage", {
          value: unit.sourceModule === "ERP" ? "ERP" : t("property-rental.factory"),
        })}
      </p>
      <ReadOnlyUnitStatement unit={unit} contract={contract} detail={detail} />
    </div>
  );
}

/** A unit another company shares: payments may be recorded, the statement is read only. */
export function SharedUnitTabs({
  unit,
  contract,
  detail,
  cashAccounts,
  testIdPrefix,
  showPaymentTab,
  contractTabDefault,
}: UnitStatementProps & {
  cashAccounts: CashAccount[];
  testIdPrefix: string;
  showPaymentTab: boolean;
  contractTabDefault: string;
}) {
  const { t } = useModuleTranslation(propertyRentalCatalog);
  return (
    <Tabs defaultValue={contractTabDefault} className="w-full">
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
        <ReadOnlyUnitStatement unit={unit} contract={contract} detail={detail} />
      </TabsContent>
    </Tabs>
  );
}
