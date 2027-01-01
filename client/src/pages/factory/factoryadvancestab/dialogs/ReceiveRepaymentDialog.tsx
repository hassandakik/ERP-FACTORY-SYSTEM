import { useState } from "react";
import { useAdminOverride } from "@/hooks/use-admin-override";
import { useWorkerAdvanceRepayment } from "../useWorkerAdvanceRepayment";
import type { AdvanceRecord } from "../types";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";

import { toIsoLocalDate } from "@/lib/format/dates";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog } from "@/i18n/catalog/factory-payroll";
import { FactoryWorkerRepaymentDialog } from "../../factoryworkerdetail/FactoryWorkerRepaymentDialog";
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
      <FactoryWorkerRepaymentDialog
        onClose={onClose}
        title={t("factory-payroll.receiveRepayment")}
        description={tNode("factory-payroll.owesOnThisAdvance", {
          workerName: advance.workerName,
          fmt: fmt(remaining),
        })}
        wrapAdminAction={wrapAdminAction}
        repaymentMutation={repayment}
        repayAdvanceId={advance.id}
        advanceDate={advance.advanceDate}
        maxRepay={remaining}
        accountRequired
        repayment={{ date, amount, cashAccountId: accountId, notes }}
        onChange={{ date: setDate, amount: setAmount, cashAccountId: setAccountId, notes: setNotes }}
      />
      {AdminDialog}
    </>
  );
}
