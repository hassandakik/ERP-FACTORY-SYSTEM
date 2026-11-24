// Extracted from ./usePropertyRentalPageState.tsx
import type { ClientErrorLike } from "@/lib/clientError";
import { Button } from "@/components/ui/button";
import { BookCheck, ClipboardList, CreditCard, Plus, RefreshCw } from "lucide-react";
import type { Unit } from "./property-rental/types";
import { ErpMobileActionsMenu } from "@/components/ui/erp-mobile-records";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { useLocation } from "wouter";
import type { UseMutationResult } from "@tanstack/react-query";

export function PropertyRentalPhoneHeaderActions({
  selectedContractIds,
  setBulkPayOpen,
  testIdPrefix,
  setCreateUnitOpen,
  unitType,
  showPaymentsLog,
  navigate,
  paymentsLogUrl,
  runMonthly,
  canPostDue,
  isPropertiesRental,
  postDue,
  contractedUnits,
  toggleSelectAll,
}: {
  selectedContractIds: Set<number>;
  setBulkPayOpen: Dispatch<SetStateAction<boolean>>;
  testIdPrefix: string;
  setCreateUnitOpen: Dispatch<SetStateAction<boolean>>;
  unitType: "WAREHOUSE" | "SHOP";
  showPaymentsLog: boolean;
  navigate: ReturnType<typeof useLocation>[1];
  paymentsLogUrl: string;
  runMonthly: UseMutationResult<Response, Error, void, unknown>;
  canPostDue: boolean;
  isPropertiesRental: boolean;
  postDue: UseMutationResult<
    { accrued: number; scheduledPaymentsPosted: number; skipped: unknown[] },
    ClientErrorLike,
    void,
    unknown
  >;
  contractedUnits: Unit[];
  toggleSelectAll: () => void;
}) {
  return (
    <>
      {selectedContractIds.size > 0 && (
        <Button onClick={() => setBulkPayOpen(true)} data-testid={`button-${testIdPrefix}-bulk-pay`}>
          <CreditCard className="h-4 w-4 me-1" />
          Pay Selected ({selectedContractIds.size})
        </Button>
      )}
      <Button onClick={() => setCreateUnitOpen(true)} data-testid={`button-${testIdPrefix}-add-unit`}>
        <Plus className="h-4 w-4 me-1" />
        {unitType === "WAREHOUSE" ? "Add Warehouse" : "Add Shop"}
      </Button>
      <ErpMobileActionsMenu
        data-testid={`button-${testIdPrefix}-actions`}
        actions={[
          showPaymentsLog && {
            label: "Payments Log",
            icon: ClipboardList,
            onSelect: () => navigate(paymentsLogUrl),
            testId: `button-${testIdPrefix}-payments-log`,
          },
          {
            label: "Run Monthly Update",
            icon: RefreshCw,
            onSelect: () => runMonthly.mutate(),
            disabled: runMonthly.isPending,
            testId: `button-${testIdPrefix}-run-monthly`,
          },
          canPostDue &&
            !isPropertiesRental && {
              label: "Post due accruals now",
              icon: BookCheck,
              onSelect: () => postDue.mutate(),
              disabled: postDue.isPending,
              testId: `button-${testIdPrefix}-post-due`,
            },
          contractedUnits.length > 0 && {
            label: selectedContractIds.size === contractedUnits.length ? "Clear selection" : "Select all",
            onSelect: toggleSelectAll,
            separated: true,
            testId: `checkbox-${testIdPrefix}-select-all`,
          },
        ]}
      />
    </>
  );
}
