// Extracted from ./Vouchers.tsx to keep that module under the source-size cap.
import type { Dispatch, SetStateAction } from "react";
import { useMutation } from "@tanstack/react-query";
import type { useAppMode } from "@/contexts/AppModeContext";
import type { useToast } from "@/hooks/use-toast";
import type { WhatsAppPromptState } from "@/lib/whatsapp-prompt";
import type { getApiRequest } from "@/lib/factoryApi";
import type { AuthMe } from "@shared/apiTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog } from "@/i18n/catalog/vouchers";
import { isHandledGlobally, saveErrorToast } from "@/lib/saveErrorToast";

export type VoucherTab = "payment" | "receipt" | "journal" | "transfer" | "transferorder" | "adjustment" | "creditnote";

export const FACTORY_VOUCHER_HIDDEN_KEYS: Record<VoucherTab, string> = {
  payment: "hide_tab_vouchers_payment",
  receipt: "hide_tab_vouchers_receipt",
  journal: "hide_tab_vouchers_journal",
  transfer: "hide_tab_vouchers_transfer",
  transferorder: "hide_tab_vouchers_transferorder",
  adjustment: "hide_tab_vouchers_adjustment",
  creditnote: "hide_tab_vouchers_creditnote",
};
export const ALL_VOUCHER_TABS: readonly VoucherTab[] = [
  "payment",
  "receipt",
  "journal",
  "transfer",
  "transferorder",
  "adjustment",
  "creditnote",
];

export interface VouchersProps {
  posUser?: Pick<AuthMe, "assignedLocationId"> | null;
}

/** Sends an account statement for one month to the account's WhatsApp (ERP or Factory route by mode). */
export function useSendWaStatementMutation({
  appMode,
  modeApiRequest,
  toast,
  setWaPendingPrompt,
}: {
  appMode: ReturnType<typeof useAppMode>;
  modeApiRequest: ReturnType<typeof getApiRequest>;
  toast: ReturnType<typeof useToast>["toast"];
  setWaPendingPrompt: Dispatch<SetStateAction<WhatsAppPromptState>>;
}) {
  const { t } = useModuleTranslation(vouchersCatalog);
  return useMutation({
    mutationFn: async ({
      accountId,
      accountType,
      month,
    }: NonNullable<import("@/lib/whatsapp-prompt").WhatsAppPromptState>) => {
      const url =
        appMode === "factory"
          ? `/api/factory/accounts/${accountId}/send-statement-whatsapp`
          : `/api/accounts/${accountId}/send-statement-whatsapp`;
      const res = await modeApiRequest("POST", url, { month, ...(accountType ? { accountType } : {}) });
      const json = await res.json();
      if (!res.ok) throw new Error(json.message || t("vouchers.failedToSendWhatsapp"));
      return json;
    },
    onSuccess: () => {
      toast({ title: t("vouchers.statementSentToWhatsapp") });
      setWaPendingPrompt(null);
    },
    onError: (error: Error) => {
      if (isHandledGlobally(error)) return;
      saveErrorToast(toast, { title: t("vouchers.whatsappSendFailed") })(error);
      setWaPendingPrompt(null);
    },
  });
}
