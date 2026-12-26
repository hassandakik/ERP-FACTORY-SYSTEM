// Extracted from ./FactoryLoadingDispatchCompareContent.tsx
import FactoryDispatchOrderFinancialReview from "./FactoryDispatchOrderFinancialReview";
import type { UseQueryResult } from "@tanstack/react-query";
import type { DispatchOrderReconciliation } from "@/pages/factory/loading-dispatch-compare/FactoryDispatchOrderFinancialReview";
import { factoryLoadingText } from "@/i18n/catalog/factory-loading";

export function buildSelectedId({
  selectedId,
  financialReconciliation,
  orderId,
  companyId,
  isSupervisor,
  refreshAllReconciliation,
}: {
  selectedId: string | undefined;
  financialReconciliation: UseQueryResult<DispatchOrderReconciliation, Error>;
  orderId: number;
  companyId: number | null | undefined;
  isSupervisor: boolean;
  refreshAllReconciliation: () => void;
}) {
  return (
    !selectedId && (
      <FactoryDispatchOrderFinancialReview
        value={financialReconciliation.data ?? null}
        loading={financialReconciliation.isPending}
        error={
          financialReconciliation.isError
            ? financialReconciliation.error instanceof Error
              ? financialReconciliation.error.message
              : factoryLoadingText("factory-loading.financialReconciliationUnavail")
            : null
        }
        orderId={orderId}
        companyId={companyId}
        isSupervisor={isSupervisor}
        onRefresh={refreshAllReconciliation}
      />
    )
  );
}
