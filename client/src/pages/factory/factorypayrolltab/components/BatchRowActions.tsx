// Extracted from ./BatchRow.tsx
import { RotateCcw, Target, Trash2, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TableCell } from "@/components/ui/table";
import type { PayrollRecord } from "../types";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { ExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog } from "@/i18n/catalog/factory-payroll";

export function BatchRowActions({
  hasProductionBonusActivity,
  payroll,
  setBonusPayrollId,
  pendingBonus,
  canPay,
  setPayTargetId,
  setPayCashAccountId,
  setPayOpen,
  isDeveloper,
  recordChanges,
  setFixAcctTargetId,
  setFixAcctCashId,
  setFixAcctOpen,
  setUndoTargetId,
  setDeleteTargetId,
}: {
  hasProductionBonusActivity: boolean;
  payroll: PayrollRecord;
  setBonusPayrollId: Dispatch<SetStateAction<number | null>>;
  pendingBonus: number;
  canPay: boolean;
  setPayTargetId: (id: number) => void;
  setPayCashAccountId: (v: string) => void;
  setPayOpen: (v: boolean) => void;
  isDeveloper: boolean | undefined;
  recordChanges: ExistingRecordChangeAccess;
  setFixAcctTargetId: (id: number) => void;
  setFixAcctCashId: (v: string) => void;
  setFixAcctOpen: (v: boolean) => void;
  setUndoTargetId: (id: number) => void;
  setDeleteTargetId: (id: number) => void;
}) {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <TableCell>
      <div className="flex items-center gap-1">
        {(hasProductionBonusActivity || payroll.status === "DRAFT") && (
          <Button
            size="icon"
            variant="ghost"
            onClick={() => setBonusPayrollId(payroll.id)}
            data-testid={`button-review-production-bonus-${payroll.id}`}
            title={t("factory-payroll.reviewProductionBonus")}
          >
            <Target
              className={`h-4 w-4 ${pendingBonus > 0 ? "text-warning-soft-foreground" : "text-muted-foreground"}`}
            />
          </Button>
        )}
        {canPay && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setPayTargetId(payroll.id);
              setPayCashAccountId("");
              setPayOpen(true);
            }}
            data-testid={`button-pay-${payroll.id}`}
          >
            {t("factory-payroll.pay")}
          </Button>
        )}
        {isDeveloper &&
          recordChanges.allowed &&
          (payroll.status === "PAID" || payroll.status === "APPROVED") &&
          !payroll.cashAccountId && (
            <Button
              size="icon"
              variant="ghost"
              onClick={() => {
                setFixAcctTargetId(payroll.id);
                setFixAcctCashId("");
                setFixAcctOpen(true);
              }}
              data-testid={`button-fix-acct-${payroll.id}`}
              title={t("factory-payroll.generateMissingAccountingEntry")}
            >
              <Wrench className="h-4 w-4 text-warning-soft-foreground" />
            </Button>
          )}
        {recordChanges.allowed && (
          <>
            <UndoReversesAllAccountingButton setUndoTargetId={setUndoTargetId} payroll={payroll} />
            <Button
              size="icon"
              variant="ghost"
              onClick={() => setDeleteTargetId(payroll.id)}
              data-testid={`button-delete-payroll-${payroll.id}`}
              title={t("factory-payroll.deletePayrollReversePayment")}
              aria-label={t("factory-payroll.deletePayrollAndReverse")}
            >
              <Trash2 className="h-4 w-4 text-destructive" />
            </Button>
          </>
        )}
      </div>
    </TableCell>
  );
}

function UndoReversesAllAccountingButton({
  setUndoTargetId,
  payroll,
}: {
  setUndoTargetId: (id: number) => void;
  payroll: PayrollRecord;
}) {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <Button
      size="icon"
      variant="ghost"
      onClick={() => setUndoTargetId(payroll.id)}
      data-testid={`button-undo-payroll-${payroll.id}`}
      title={t("factory-payroll.undoReversesAllAccounting")}
    >
      <RotateCcw className="h-4 w-4 text-muted-foreground" />
    </Button>
  );
}
