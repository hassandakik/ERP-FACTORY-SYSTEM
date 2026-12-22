/**
 * UnitContractActionTabs — full action tabs for an owned unit with an active contract.
 *
 * Extracted from UnitActionDialog.tsx to keep that module under the source-size cap.
 */
import { Tabs } from "@/components/ui/tabs";
import type { Contract, LedgerRow, Payment, Unit } from "../types";
import {
  UnitContractActionTabList,
  UnitContractChangePanels,
  UnitContractStatementPanels,
  type UnitContractActionTabsProps,
} from "./UnitContractActionTabParts";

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

export function UnitContractActionTabs(props: UnitContractActionTabsProps) {
  return (
    <Tabs defaultValue={props.contractTabDefault} className="w-full">
      <UnitContractActionTabList
        testIdPrefix={props.testIdPrefix}
        showPaymentTab={props.showPaymentTab}
        showFormerTenants={props.showFormerTenants}
        recordChangesAllowed={props.recordChangesAllowed}
        recordChangeReason={props.recordChangeReason}
      />
      <UnitContractStatementPanels {...props} />
      <UnitContractChangePanels {...props} />
    </Tabs>
  );
}
