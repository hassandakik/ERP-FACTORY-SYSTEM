import type { PayrollMutation } from "./payrollContracts";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import { Loader2 } from "lucide-react";
import type { Employee } from "@shared/schema";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog } from "@/i18n/catalog/payroll";

export interface WorkerDeductionDialogProps {
  target: Employee | null;
  onClose: () => void;
  amount: string;
  setAmount: (val: string) => void;
  reason: string;
  setReason: (val: string) => void;
  date: string;
  setDate: (val: string) => void;
  mutation: PayrollMutation;
}

export function WorkerDeductionDialog({
  target,
  onClose,
  amount,
  setAmount,
  reason,
  setReason,
  date,
  setDate,
  mutation,
}: WorkerDeductionDialogProps) {
  const { t } = useModuleTranslation(payrollCatalog);
  return (
    <Dialog
      open={!!target}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent data-testid="dialog-worker-deduction">
        <DialogHeader>
          <DialogTitle>{t("payroll.addDeduction")}</DialogTitle>
          <DeductionPendingDialog target={target} />
        </DialogHeader>
        <div className="space-y-4 pt-1">
          <div className="space-y-1.5">
            <Label htmlFor="ded-amount">{t("payroll.amount")}</Label>
            <NumericInput
              id="ded-amount"
              min="0.01"
              step="0.01"
              placeholder="0.00"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              data-testid="input-worker-deduction-amount"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ded-reason">{t("payroll.reasonOptionalLabel")}</Label>
            <Input
              id="ded-reason"
              placeholder={t("payroll.eGUniformDamage")}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              data-testid="input-worker-deduction-reason"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ded-date">{t("payroll.date")}</Label>
            <Input
              id="ded-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              data-testid="input-worker-deduction-date"
            />
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onClose} data-testid="button-cancel-worker-deduction">
            {t("payroll.cancel")}
          </Button>
          <Button
            onClick={() => mutation.mutate()}
            disabled={mutation.isPending || !amount}
            data-testid="button-submit-worker-deduction"
          >
            {mutation.isPending ? <Loader2 className="h-4 w-4 animate-spin me-2" /> : null}
            {t("payroll.saveDeduction")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function DeductionPendingDialog({ target }: { target: WorkerDeductionDialogProps["target"] }) {
  const { t } = useModuleTranslation(payrollCatalog);
  return (
    <DialogDescription>
      {target
        ? t("payroll.deductionPending", {
            filter: String([target.firstName, target.lastName].filter(Boolean).join(" ")),
          })
        : t("payroll.addPendingDeduction")}
    </DialogDescription>
  );
}

// We can add other specific large dialogs here if needed
