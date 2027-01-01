import { useSaveAction } from "@/hooks/use-save-action";
import { z } from "zod";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormSelectField } from "@/components/form-dialog/FormDialogFields";
import { requiredChoice } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import type { getApiRequest } from "@/lib/factoryApi";
import type { Employee } from "@shared/schema";
import type { SalaryAdvance } from "./payrollSchemas";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog } from "@/i18n/catalog/payroll";

interface AdvanceReassignDialogProps {
  target: SalaryAdvance | null;
  workers: Employee[];
  companyId: number | undefined;
  apiRequest: ReturnType<typeof getApiRequest>;
  onClose: () => void;
}

const reassignSchema = z.object({ workerId: requiredChoice() });

/** Admin/Owner/Developer correction of the worker a salary advance belongs to. */
export function AdvanceReassignDialog({ target, workers, companyId, apiRequest, onClose }: AdvanceReassignDialogProps) {
  const { t, tNode } = useModuleTranslation(payrollCatalog);
  const recordChanges = useExistingRecordChangeAccess();
  const { formatAmount } = useCurrencyContext();
  const form = useFormDialogForm(reassignSchema, { workerId: "" });
  const workerId = form.watch("workerId");

  const reassignAdvanceMutation = useSaveAction({
    mutationFn: async ({ advanceId, employeeId }: { advanceId: number; employeeId: number }) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      return await apiRequest("PATCH", `/api/salary-advances/${advanceId}/worker`, { employeeId });
    },
    invalidate: [
      ["/api/salary-advances", companyId],
      ["/api/salary-advance-deductions", companyId],
      ["/api/payroll/employees-with-balances", companyId],
      ["/api/stats/net-profit"],
      [API.vouchers.root.path],
    ],
    success: { title: t("payroll.advanceUpdated"), description: t("payroll.advanceNowAssigned") },
    onSaved: () => {
      onClose();
    },
    errorTitle: t("payroll.unableChangeWorker"),
  });

  return (
    <FormDialog
      open={!!target}
      onOpenChange={(open) => !open && onClose()}
      form={form}
      title={t("payroll.changeAdvanceWorker")}
      description={
        <>
          {tNode("payroll.reassignAmountDate", {
            value: target ? formatAmount(parseFloat(target.amount)) : t("payroll.advance"),
            employeeName: target?.employeeName,
          })}
        </>
      }
      resetValues={() => ({ workerId: target ? String(target.employeeId) : "" })}
      onSubmit={async (values) => {
        if (!target) return;
        await reassignAdvanceMutation.mutateAsync({ advanceId: target.id, employeeId: Number(values.workerId) });
      }}
      pending={reassignAdvanceMutation.isPending}
      submit={{
        disabled: !target || Number(workerId) === target?.employeeId,
        hidden: !recordChanges.allowed,
        label: t("payroll.saveWorker"),
        testId: "button-confirm-reassign-advance",
      }}
      otherErrors="caller"
      contentClassName="max-w-md"
    >
      <FormSelectField
        control={form.control}
        name="workerId"
        label={t("payroll.correctWorker")}
        testId="select-reassign-advance-worker"
        placeholder={t("payroll.selectWorker")}
        description={t("payroll.linkedAccounting")}
        options={workers.map((worker) => ({
          value: String(worker.id),
          label: `${worker.code ? `${worker.code} - ` : ""}${worker.firstName} ${worker.lastName}`,
        }))}
      />
    </FormDialog>
  );
}
