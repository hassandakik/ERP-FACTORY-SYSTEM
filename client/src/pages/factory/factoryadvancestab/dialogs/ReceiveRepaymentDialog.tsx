import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAdminOverride } from "@/hooks/use-admin-override";
import { FactoryWorkerRepaymentActions } from "../../factory-worker-detail/FactoryWorkerRepaymentActions";
import { FactoryWorkerRepaymentFields } from "../../factory-worker-detail/FactoryWorkerRepaymentFields";
import { useWorkerAdvanceRepayment } from "../useWorkerAdvanceRepayment";
import type { AdvanceRecord } from "../types";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";

import { toIsoLocalDate } from "@/lib/format/dates";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog } from "@/i18n/catalog/factory-payroll";
export function ReceiveRepaymentDialog({ advance, onClose }: { advance: AdvanceRecord; onClose: () => void }) {
  const { t, tNode } = useModuleTranslation(factoryPayrollCatalog);
  const fmt = useDisplayUsdFormatter();
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(() => toIsoLocalDate(new Date()));
  const [accountId, setAccountId] = useState("");
  const [notes, setNotes] = useState("");
  const { wrapAdminAction, AdminDialog } = useAdminOverride();
  const repayment = useWorkerAdvanceRepayment(onClose);
  const remaining = Number(advance.remainingBalance);

  return (
    <>
      <Dialog open onOpenChange={(open) => !open && !repayment.isPending && onClose()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("factory-payroll.receiveRepayment")}</DialogTitle>
            <DialogDescription>
              {tNode("factory-payroll.owesOnThisAdvance", { workerName: advance.workerName, fmt: fmt(remaining) })}
            </DialogDescription>
          </DialogHeader>
          <FactoryWorkerRepaymentFields
            advanceDate={advance.advanceDate}
            repayDate={date}
            setRepayDate={setDate}
            maxRepay={remaining}
            repayAmount={amount}
            setRepayAmount={setAmount}
            repayCashAccountId={accountId}
            setRepayCashAccountId={setAccountId}
            repayNotes={notes}
            setRepayNotes={setNotes}
            accountRequired
          />
          <FactoryWorkerRepaymentActions
            onClose={onClose}
            wrapAdminAction={wrapAdminAction}
            repaymentMutation={repayment}
            repayAdvanceId={advance.id}
            advanceDate={advance.advanceDate}
            maxRepay={remaining}
            accountRequired
            repayDate={date}
            repayAmount={amount}
            repayCashAccountId={accountId}
            repayNotes={notes}
          />
        </DialogContent>
      </Dialog>
      {AdminDialog}
    </>
  );
}
