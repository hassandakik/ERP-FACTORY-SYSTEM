// Extracted from ./PayrollPaymentDialogs.tsx
import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
import { Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import type { FactoryPayrollState } from "../useFactoryPayroll";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { CashAccount } from "@/pages/factory/factorypayrolltab/types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog } from "@/i18n/catalog/factory-payroll";

export function PayrollFixAccountingDialog({
  fixAcctOpen,
  setFixAcctOpen,
  setFixAcctTargetId,
  cashAccounts,
  fixAcctCashId,
  setFixAcctCashId,
  fixAcctTargetId,
  fixAcctMutation,
}: {
  fixAcctOpen: boolean;
  setFixAcctOpen: Dispatch<SetStateAction<boolean>>;
  setFixAcctTargetId: Dispatch<SetStateAction<number | null>>;
  cashAccounts: CashAccount[] | undefined;
  fixAcctCashId: string;
  setFixAcctCashId: Dispatch<SetStateAction<string>>;
  fixAcctTargetId: number | null;
  fixAcctMutation: { payroll: FactoryPayrollState }["payroll"]["fixAcctMutation"];
}) {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <Dialog
      open={fixAcctOpen}
      onOpenChange={(open) => {
        if (!open) {
          setFixAcctOpen(false);
          setFixAcctTargetId(null);
        }
      }}
    >
      <DialogContent className="max-w-sm" data-testid="dialog-fix-accounting">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Wrench className="h-4 w-4 text-warning-soft-foreground" />
            {t("factory-payroll.generateAccountingEntry")}
          </DialogTitle>
          <DialogDescription>{t("factory-payroll.thisPayrollWasMarked")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1">
            <Label className="text-xs">{t("factory-payroll.cashBankAccount")}</Label>
            <UnifiedAccountPicker
              options={(cashAccounts ?? []).map((a) => ({ value: String(a.id), name: a.name }))}
              value={fixAcctCashId}
              onChange={setFixAcctCashId}
              placeholder={t("factory-payroll.selectAccount")}
              testId="select-fix-cash-account"
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setFixAcctOpen(false)}>
            {t("factory-payroll.cancel")}
          </Button>
          <Button
            onClick={() => fixAcctTargetId && fixAcctMutation.mutate({ id: fixAcctTargetId, cashId: fixAcctCashId })}
            disabled={fixAcctMutation.isPending || !fixAcctCashId}
            data-testid="button-confirm-fix-acct"
          >
            {fixAcctMutation.isPending ? t("factory-payroll.generating") : t("factory-payroll.generateEntry")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
