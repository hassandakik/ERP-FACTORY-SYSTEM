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
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { propertyRentalCatalog, propertyRentalText } from "@/i18n/catalog/property-rental";

/** Selects every contract, or clears the selection. */
const selectAllAction = (
  selectedContractIds: Set<number>,
  contractedUnits: Unit[],
  toggleSelectAll: () => void,
  testIdPrefix: string
) => ({
  label:
    selectedContractIds.size === contractedUnits.length
      ? propertyRentalText("property-rental.clearSelection")
      : propertyRentalText("property-rental.selectAll"),
  onSelect: toggleSelectAll,
  separated: true,
  testId: `checkbox-${testIdPrefix}-select-all`,
});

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
  runMonthly: UseMutationResult<Response, ClientErrorLike, void, unknown>;
  canPostDue: boolean;
  postDue: UseMutationResult<
    { accrued: number; scheduledPaymentsPosted: number; skipped: unknown[] },
    ClientErrorLike,
    void,
    unknown
  >;
  contractedUnits: Unit[];
  toggleSelectAll: () => void;
}) {
  const { t, tNode } = useModuleTranslation(propertyRentalCatalog);
  return (
    <>
      {selectedContractIds.size > 0 && (
        <Button onClick={() => setBulkPayOpen(true)} data-testid={`button-${testIdPrefix}-bulk-pay`}>
          <CreditCard className="h-4 w-4 me-1" />
          {tNode("property-rental.paySelected", { size: selectedContractIds.size })}
        </Button>
      )}
      <Button onClick={() => setCreateUnitOpen(true)} data-testid={`button-${testIdPrefix}-add-unit`}>
        <Plus className="h-4 w-4 me-1" />
        {unitType === "WAREHOUSE" ? t("property-rental.addWarehouse") : t("property-rental.addShop")}
      </Button>
      <ErpMobileActionsMenu
        data-testid={`button-${testIdPrefix}-actions`}
        actions={[
          showPaymentsLog && {
            label: t("property-rental.paymentsLog"),
            icon: ClipboardList,
            onSelect: () => navigate(paymentsLogUrl),
            testId: `button-${testIdPrefix}-payments-log`,
          },
          {
            label: t("property-rental.runMonthlyUpdate"),
            icon: RefreshCw,
            onSelect: () => runMonthly.mutate(),
            disabled: runMonthly.isPending,
            testId: `button-${testIdPrefix}-run-monthly`,
          },
          canPostDue && {
            label: t("property-rental.postDueAccrualsNow"),
            icon: BookCheck,
            onSelect: () => postDue.mutate(),
            disabled: postDue.isPending,
            testId: `button-${testIdPrefix}-post-due`,
          },
          contractedUnits.length > 0 &&
            selectAllAction(selectedContractIds, contractedUnits, toggleSelectAll, testIdPrefix),
        ]}
      />
    </>
  );
}
