import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { SplitVoucherPlan } from "@shared/schema";
import {
  buildSplitVoucherSchedule,
  splitVoucherInputSchema,
  type SplitVoucherInput,
  type SplitVoucherPeriod,
} from "@shared/splitVoucherSchedule";
import { API } from "@/lib/api/endpoints";
import { apiRequest } from "@/lib/queryClient";
import { useSaveAction } from "@/hooks/use-save-action";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog } from "@/i18n/catalog/vouchers";
const ENDPOINT = "/api/split-voucher-plans";
export type AccountOption = { id: number; name: string; code: string; accountType?: string };
export type Workspace = {
  plans: SplitVoucherPlan[];
  ledgers: AccountOption[];
  banks: AccountOption[];
  today: string;
  defaultPrepaidAccountId: number | null;
};

function schedulePreview(input: Pick<SplitVoucherInput, "startDate" | "endDate" | "total">): SplitVoucherPeriod[] {
  try {
    return buildSplitVoucherSchedule(input);
  } catch {
    return [];
  }
}

export function useSplitVoucherForm(
  companyId: number,
  voucherType: "Payment" | "Journal",
  requestId: string,
  resetRequest: () => void,
  open: boolean
) {
  const [mode, setMode] = useState<SplitVoucherInput["mode"]>("prepaid");
  const [paymentDate, setPaymentDate] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [total, setTotal] = useState("");
  const [description, setDescription] = useState("");
  const [cash, setCash] = useState("");
  const [expense, setExpense] = useState("");
  const [prepaid, setPrepaid] = useState("");
  const queryKey = [ENDPOINT, companyId];
  const workspace = useQuery<Workspace>({
    queryKey,
    queryFn: async () => (await apiRequest("GET", `${ENDPOINT}?companyId=${companyId}`)).json(),
    refetchInterval: 30_000,
    enabled: open,
  });
  const selectedPrepaid = prepaid || String(workspace.data?.defaultPrepaidAccountId ?? "auto");
  const input = splitVoucherInputSchema.safeParse({
    companyId,
    voucherType,
    requestId,
    mode,
    paymentDate: mode === "prepaid" ? paymentDate || workspace.data?.today || "" : null,
    startDate,
    endDate,
    total,
    description,
    cashAccountType: cash.split(":")[0],
    cashAccountId: Number(cash.split(":")[1]),
    expenseAccountId: Number(expense),
    prepaidAccountId: mode === "prepaid" && selectedPrepaid !== "auto" ? Number(selectedPrepaid) : null,
  });
  const periods = schedulePreview({ startDate, endDate, total });
  const { save, cancel } = useSplitVoucherActions(companyId, queryKey, () => {
    resetRequest();
    setTotal("");
    setDescription("");
  });
  return {
    workspace,
    input,
    periods,
    save,
    cancel,
    mode,
    setMode,
    paymentDate,
    setPaymentDate,
    startDate,
    setStartDate,
    endDate,
    setEndDate,
    total,
    setTotal,
    description,
    setDescription,
    cash,
    setCash,
    expense,
    setExpense,
    prepaid: selectedPrepaid,
    setPrepaid,
  };
}

function useSplitVoucherActions(companyId: number, queryKey: readonly unknown[], onSaved: () => void) {
  const { t } = useModuleTranslation(vouchersCatalog);
  const save = useSaveAction({
    mutationFn: async (data: SplitVoucherInput) => (await apiRequest("POST", ENDPOINT, data)).json(),
    invalidate: [
      queryKey,
      [API.vouchers.root.path],
      [API.daybook.root.path],
      [API.factory.daybook.path],
      [API.accounts.all.path],
      ["/api/stats/net-profit"],
      [API.ledgerAccounts.list.path],
      [API.bankAccounts.list.path],
    ],
    waitForRefresh: true,
    success: t("vouchers.splitSaved"),
    errorTitle: t("vouchers.saveFailed"),
    onSaved,
  });
  const cancel = useSaveAction({
    mutationFn: async (id: number) => (await apiRequest("POST", ENDPOINT + "/cancel", { companyId, id })).json(),
    invalidate: [queryKey],
    waitForRefresh: true,
    success: t("vouchers.cancelled"),
    errorTitle: t("vouchers.saveFailed"),
  });
  return { save, cancel };
}
export type SplitVoucherFormModel = ReturnType<typeof useSplitVoucherForm>;
