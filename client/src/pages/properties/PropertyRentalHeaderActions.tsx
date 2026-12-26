// Extracted from ./usePropertyRentalPageState.tsx
import type { ClientErrorLike } from "@/lib/clientError";
import { Button } from "@/components/ui/button";
import { BookCheck, ClipboardList, CreditCard, Plus, RefreshCw } from "lucide-react";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { useLocation } from "wouter";
import type { UseMutationResult } from "@tanstack/react-query";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { propertyRentalCatalog } from "@/i18n/catalog/property-rental";

/** Runs the monthly rent update. */
function RunMonthlyButton({
  runMonthly,
  testIdPrefix,
}: {
  runMonthly: UseMutationResult<Response, ClientErrorLike, void, unknown>;
  testIdPrefix: string;
}) {
  const { t } = useModuleTranslation(propertyRentalCatalog);
  return (
    <Button
      variant="outline"
      size="sm"
      onClick={() => runMonthly.mutate()}
      disabled={runMonthly.isPending}
      data-testid={`button-${testIdPrefix}-run-monthly`}
    >
      <RefreshCw className={`h-4 w-4 me-1 ${runMonthly.isPending ? "animate-spin" : ""}`} />
      {t("property-rental.runMonthlyUpdate")}
    </Button>
  );
}

export function PropertyRentalHeaderActions({
  selectedContractIds,
  setBulkPayOpen,
  testIdPrefix,
  showPaymentsLog,
  navigate,
  paymentsLogUrl,
  runMonthly,
  canPostDue,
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
  runMonthly: UseMutationResult<Response, ClientErrorLike, void, unknown>;
  canPostDue: boolean;
  postDue: UseMutationResult<
    { accrued: number; scheduledPaymentsPosted: number; skipped: unknown[] },
    ClientErrorLike,
    void,
    unknown
  >;
  setCreateUnitOpen: Dispatch<SetStateAction<boolean>>;
  unitType: "WAREHOUSE" | "SHOP";
}) {
  const { t, tNode } = useModuleTranslation(propertyRentalCatalog);
  return (
    <>
      {selectedContractIds.size > 0 && (
        <Button size="sm" onClick={() => setBulkPayOpen(true)} data-testid={`button-${testIdPrefix}-bulk-pay`}>
          <CreditCard className="h-4 w-4 me-1" />
          {tNode("property-rental.paySelected", { size: selectedContractIds.size })}
        </Button>
      )}
      {showPaymentsLog && (
        <Button
          variant="outline"
          size="sm"
          onClick={() => navigate(paymentsLogUrl)}
          data-testid={`button-${testIdPrefix}-payments-log`}
        >
          <ClipboardList className="h-4 w-4 me-1" />
          {t("property-rental.paymentsLog")}
        </Button>
      )}
      <RunMonthlyButton runMonthly={runMonthly} testIdPrefix={testIdPrefix} />
      {canPostDue && (
        <Button
          variant="outline"
          size="sm"
          onClick={() => postDue.mutate()}
          disabled={postDue.isPending}
          data-testid={`button-${testIdPrefix}-post-due`}
        >
          <BookCheck className="h-4 w-4 me-1" />
          {t("property-rental.postDueAccrualsNow")}
        </Button>
      )}
      <Button onClick={() => setCreateUnitOpen(true)} size="sm" data-testid={`button-${testIdPrefix}-add-unit`}>
        <Plus className="h-4 w-4 me-1" />
        {unitType === "WAREHOUSE" ? t("property-rental.addWarehouse") : t("property-rental.addShop")}
      </Button>
    </>
  );
}
