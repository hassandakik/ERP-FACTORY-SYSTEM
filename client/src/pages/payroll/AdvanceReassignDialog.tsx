import { useMutation } from "@tanstack/react-query";
import { z } from "zod";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormSelectField } from "@/components/form-dialog/FormDialogFields";
import { requiredChoice } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { useToast } from "@/hooks/use-toast";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { queryClient } from "@/lib/queryClient";
import type { getApiRequest } from "@/lib/factoryApi";
import type { Employee } from "@shared/schema";
import type { SalaryAdvance } from "./payrollSchemas";
import { API } from "@/lib/api/endpoints";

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
  const { toast } = useToast();
  const recordChanges = useExistingRecordChangeAccess();
  const { formatAmount } = useCurrencyContext();
  const form = useFormDialogForm(reassignSchema, { workerId: "" });
  const workerId = form.watch("workerId");

  const reassignAdvanceMutation = useMutation({
    mutationFn: async ({ advanceId, employeeId }: { advanceId: number; employeeId: number }) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      return await apiRequest("PATCH", `/api/salary-advances/${advanceId}/worker`, { employeeId });
    },
    onSuccess: () => {
      toast({ title: "Advance updated", description: "The advance is now assigned to the selected worker." });
      void queryClient.invalidateQueries({ queryKey: ["/api/salary-advances", companyId] });
      void queryClient.invalidateQueries({ queryKey: ["/api/salary-advance-deductions", companyId] });
      void queryClient.invalidateQueries({ queryKey: ["/api/payroll/employees-with-balances", companyId] });
      void queryClient.invalidateQueries({ queryKey: ["/api/stats/net-profit"] });
      void queryClient.invalidateQueries({ queryKey: [API.vouchers.root.path] });
      onClose();
    },
    onError: (error: Error) => {
      toast({ title: "Unable to change worker", description: error.message, variant: "destructive" });
    },
  });

  return (
    <FormDialog
      open={!!target}
      onOpenChange={(open) => !open && onClose()}
      form={form}
      title="Change Advance Worker"
      description={
        <>
          Reassign {target ? formatAmount(parseFloat(target.amount)) : "this advance"} from {target?.employeeName}. The
          amount, date and remaining balance stay unchanged.
        </>
      }
      resetValues={() => ({ workerId: target ? String(target.employeeId) : "" })}
      onSubmit={async (values) => {
        if (!target) return;
        await reassignAdvanceMutation.mutateAsync({ advanceId: target.id, employeeId: Number(values.workerId) });
      }}
      pending={reassignAdvanceMutation.isPending}
      submitDisabled={!target || Number(workerId) === target?.employeeId}
      hideSubmit={!recordChanges.allowed}
      submitLabel="Save Worker"
      otherErrors="caller"
      contentClassName="max-w-md"
      submitTestId="button-confirm-reassign-advance"
    >
      <FormSelectField
        control={form.control}
        name="workerId"
        label="Correct Worker"
        testId="select-reassign-advance-worker"
        placeholder="Select worker"
        description="The linked accounting entry will move to the corrected worker. An advance with applied repayments or in a closed accounting period cannot be reassigned."
        options={workers.map((worker) => ({
          value: String(worker.id),
          label: `${worker.code ? `${worker.code} - ` : ""}${worker.firstName} ${worker.lastName}`,
        }))}
      />
    </FormDialog>
  );
}
