import { assertRecordChange } from "./utils";
import { useSaveAction } from "@/hooks/use-save-action";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { apiRequest } from "@/lib/queryClient";
import { refreshLists } from "@/lib/refreshGroups";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog } from "@/i18n/catalog/factory-payroll";

interface RepaymentInput {
  advanceId: number;
  repaymentDate: string;
  amount: string;
  cashAccountId?: number;
  requireReceipt: boolean;
  notes?: string;
}

export function useWorkerAdvanceRepayment(onRecorded: () => void) {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  const recordChanges = useExistingRecordChangeAccess();

  return useSaveAction({
    mutationFn: async ({ advanceId, ...payment }: RepaymentInput) => {
      assertRecordChange(recordChanges);
      const res = await apiRequest("POST", `/api/factory/advances/${advanceId}/repayments`, payment);
      return (await res.json()) as { voucherNumber: string | null };
    },
    success: ({ voucherNumber }) => ({
      title: t("factory-payroll.repaymentRecorded"),
      description: voucherNumber
        ? t("factory-payroll.receiptVoucher", { voucherNumber: String(voucherNumber) })
        : undefined,
    }),
    onSaved: () => {
      for (const key of [
        "/api/factory/advances",
        "/api/factory/advance-repayments",
        "/api/factory/advances/reconcile/preview",
        "/api/factory/advances/repayment-audit",
        "/api/factory/workers/amount-due",
        API.factory.workers.path,
        API.factory.daybook.path,
        "/api/factory/cash-account-balance",
        "/api/factory/payrolls/preview",
        "/api/factory/payrolls/preview/projection",
      ]) {
        refreshLists([[key]]);
      }
      onRecorded();
    },
    errorTitle: t("factory-payroll.repaymentFailed"),
  });
}
