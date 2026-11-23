// Extracted from ./usePropertyRentalPageState.tsx
import type { ClientErrorLike } from "@/lib/clientError";
import { Button } from "@/components/ui/button";
import { BookCheck, ClipboardList, CreditCard, Plus, RefreshCw } from "lucide-react";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { useLocation } from "wouter";
import type { UseMutationResult } from "@tanstack/react-query";

export function PropertyRentalPageStateSection2({
  selectedContractIds,
  setBulkPayOpen,
  testIdPrefix,
  showPaymentsLog,
  navigate,
  paymentsLogUrl,
  runMonthly,
  canPostDue,
  isPropertiesRental,
  postDue,
  setCreateUnitOpen,
  unitType,
}: {
  selectedContractIds: Set<number>;
  setBulkPayOpen: Dispatch<SetStateAction<boolean>>;
  testIdPrefix: string;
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
  setCreateUnitOpen: Dispatch<SetStateAction<boolean>>;
  unitType: "WAREHOUSE" | "SHOP";
}) {
  return (
    <>
      {selectedContractIds.size > 0 && (
        <Button size="sm" onClick={() => setBulkPayOpen(true)} data-testid={`button-${testIdPrefix}-bulk-pay`}>
          <CreditCard className="h-4 w-4 mr-1" />
          Pay Selected ({selectedContractIds.size})
        </Button>
      )}
      {showPaymentsLog && (
        <Button
          variant="outline"
          size="sm"
          onClick={() => navigate(paymentsLogUrl)}
          data-testid={`button-${testIdPrefix}-payments-log`}
        >
          <ClipboardList className="h-4 w-4 mr-1" />
          Payments Log
        </Button>
      )}
      <Button
        variant="outline"
        size="sm"
        onClick={() => runMonthly.mutate()}
        disabled={runMonthly.isPending}
        data-testid={`button-${testIdPrefix}-run-monthly`}
      >
        <RefreshCw className={`h-4 w-4 mr-1 ${runMonthly.isPending ? "animate-spin" : ""}`} />
        Run Monthly Update
      </Button>
      {canPostDue && !isPropertiesRental && (
        <Button
          variant="outline"
          size="sm"
          onClick={() => postDue.mutate()}
          disabled={postDue.isPending}
          data-testid={`button-${testIdPrefix}-post-due`}
        >
          <BookCheck className="h-4 w-4 mr-1" />
          Post due accruals now
        </Button>
      )}
      <Button onClick={() => setCreateUnitOpen(true)} size="sm" data-testid={`button-${testIdPrefix}-add-unit`}>
        <Plus className="h-4 w-4 mr-1" />
        {unitType === "WAREHOUSE" ? "Add Warehouse" : "Add Shop"}
      </Button>
    </>
  );
}
