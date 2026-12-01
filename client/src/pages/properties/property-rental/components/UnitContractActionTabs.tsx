/**
 * UnitContractActionTabs — full action tabs for an owned unit with an active contract.
 *
 * Extracted from UnitActionDialog.tsx to keep that module under the source-size cap.
 */
import { queryClient } from "@/lib/queryClient";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DollarSign, FileEdit, Send, XCircle, UserCog } from "lucide-react";
import type { CashAccount, Contract, LedgerRow, Payment, Unit } from "../types";
import { PaymentForm } from "./PaymentForm";
import { ModifyRentForm } from "./ModifyRentForm";
import { GuaranteeForm } from "./GuaranteeForm";
import { EndContractForm } from "./EndContractForm";
import { EditInfoForm } from "./EditInfoForm";
import { LedgerView } from "./LedgerView";
import { RentalUnitDocuments } from "./RentalUnitDocuments";

export type UnitActionDetail = {
  unit: Unit;
  contract: Contract | null;
  ledger: LedgerRow[];
  postedPayments: Payment[];
  scheduledPayments: Payment[];
  guaranteePayments: Payment[];
  pastContracts: Contract[];
  isShared?: boolean;
};

export function UnitContractActionTabs({
  unit,
  contract,
  detail,
  cashAccounts,
  onClose,
  unitType,
  testIdPrefix,
  apiBase,
  companyId,
  showPaymentTab,
  contractTabDefault,
  recordChangesAllowed,
  recordChangeReason,
}: {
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
  contractTabDefault: string;
  recordChangesAllowed: boolean;
  recordChangeReason: string | undefined;
}) {
  return (
    <Tabs defaultValue={contractTabDefault} className="w-full">
      <div className="erp-mobile-scroll-tabs pb-1">
        <TabsList className="w-max min-w-full sm:min-w-0 sm:w-fit" aria-label="Rental unit actions">
          {showPaymentTab && (
            <TabsTrigger value="payment" data-testid={`tab-${testIdPrefix}-payment`}>
              <DollarSign className="h-4 w-4 mr-1" />
              Payment
            </TabsTrigger>
          )}
          <TabsTrigger value="ledger" data-testid={`tab-${testIdPrefix}-ledger`}>
            Statement
          </TabsTrigger>
          <TabsTrigger
            value="edit"
            disabled={!recordChangesAllowed}
            title={recordChangeReason}
            data-testid={`tab-${testIdPrefix}-edit`}
          >
            <UserCog className="h-4 w-4 mr-1" />
            Edit Info
          </TabsTrigger>
          <TabsTrigger
            value="modify"
            disabled={!recordChangesAllowed}
            title={recordChangeReason}
            data-testid={`tab-${testIdPrefix}-modify`}
          >
            <FileEdit className="h-4 w-4 mr-1" />
            Modify Rent
          </TabsTrigger>
          <TabsTrigger
            value="guarantee"
            disabled={!recordChangesAllowed}
            title={recordChangeReason}
            data-testid={`tab-${testIdPrefix}-guarantee`}
          >
            <Send className="h-4 w-4 mr-1" />
            Guarantee
          </TabsTrigger>
          <TabsTrigger
            value="end"
            disabled={!recordChangesAllowed}
            title={recordChangeReason}
            data-testid={`tab-${testIdPrefix}-end`}
          >
            <XCircle className="h-4 w-4 mr-1" />
            End Contract
          </TabsTrigger>
          <TabsTrigger value="documents" data-testid={`tab-${testIdPrefix}-documents`}>
            Documents
          </TabsTrigger>
        </TabsList>
      </div>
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
          onNoteUpdated={() => queryClient.invalidateQueries({ queryKey: [apiBase + "/units", unit.id, "detail"] })}
        />
      </TabsContent>
      <TabsContent value="documents">
        <RentalUnitDocuments
          key={`${companyId}-${apiBase}-${unit.id}`}
          apiBase={apiBase}
          unitId={unit.id}
          companyId={companyId}
        />
      </TabsContent>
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
    </Tabs>
  );
}
