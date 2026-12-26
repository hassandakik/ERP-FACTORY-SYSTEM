import { useState } from "react";
import { useSaveAction } from "@/hooks/use-save-action";
import { API } from "@/lib/api/endpoints";
import { apiRequest } from "@/lib/queryClient";
import { assertRecordChange } from "../utils";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog } from "@/i18n/catalog/factory-payroll";

/** The cash account correction dialog and its posting. */
export function useCashAdjustment(recordChanges: Parameters<typeof assertRecordChange>[0]) {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  const [cashAdjOpen, setCashAdjOpen] = useState(false);
  const [cashAdjForm, setCashAdjForm] = useState({
    cashAccountId: "",
    amount: "",
    direction: "credit",
    date: "",
    narration: "Cash balance adjustment",
  });
  const cashAdjMutation = useSaveAction({
    mutationFn: async (data: typeof cashAdjForm) => {
      assertRecordChange(recordChanges);
      const res = await apiRequest("POST", API.factory.advanceCashAdjustment.path, {
        cashAccountId: parseInt(data.cashAccountId),
        amount: data.amount,
        direction: data.direction,
        date: data.date,
        narration: data.narration,
      });
      return res.json();
    },
    success: {
      title: t("factory-payroll.adjustmentPosted"),
      description: t("factory-payroll.cashAccountBalanceCorrected"),
    },
    onSaved: () => {
      setCashAdjOpen(false);
      setCashAdjForm({
        cashAccountId: "",
        amount: "",
        direction: "credit",
        date: "",
        narration: "Cash balance adjustment",
      });
    },
    errorTitle: t("factory-payroll.saveFailed"),
  });
  return { cashAdjOpen, setCashAdjOpen, cashAdjForm, setCashAdjForm, cashAdjMutation };
}
