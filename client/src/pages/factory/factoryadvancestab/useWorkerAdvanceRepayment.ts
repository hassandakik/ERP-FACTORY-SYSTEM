import { assertRecordChange } from "./utils";
import { useMutation } from "@tanstack/react-query";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { isHandledGlobally } from "../factoryworkerdetail/useFactoryWorkerDetailModelTypes";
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
  const { toast } = useToast();
  const recordChanges = useExistingRecordChangeAccess();

  return useMutation({
    mutationFn: async ({ advanceId, ...payment }: RepaymentInput) => {
      assertRecordChange(recordChanges);
      const res = await apiRequest("POST", `/api/factory/advances/${advanceId}/repayments`, payment);
      return (await res.json()) as { voucherNumber: string | null };
    },
    onSuccess: ({ voucherNumber }) => {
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
        void queryClient.invalidateQueries({ queryKey: [key] });
      }
      toast({
        title: t("factory-payroll.repaymentRecorded"),
        description: voucherNumber
          ? t("factory-payroll.receiptVoucher", { voucherNumber: String(voucherNumber) })
          : undefined,
      });
      onRecorded();
    },
    onError: (err: Error) => {
      if (!isHandledGlobally(err))
        toast({ title: t("factory-payroll.repaymentFailed"), description: err.message, variant: "destructive" });
    },
  });
}
