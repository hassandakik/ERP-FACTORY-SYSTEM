// Extracted from ./Vouchers.tsx to keep that module under the source-size cap.
import type { Dispatch, SetStateAction } from "react";
import type { useAppMode } from "@/contexts/AppModeContext";
import type { WhatsAppPromptState } from "@/lib/whatsapp-prompt";
import type { getApiRequest } from "@/lib/factoryApi";
import type { AuthMe } from "@shared/apiTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog } from "@/i18n/catalog/vouchers";
import { isHandledGlobally } from "@/lib/saveErrorToast";
import { useSaveAction } from "@/hooks/use-save-action";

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
  setWaPendingPrompt,
}: {
  appMode: ReturnType<typeof useAppMode>;
  modeApiRequest: ReturnType<typeof getApiRequest>;
  setWaPendingPrompt: Dispatch<SetStateAction<WhatsAppPromptState>>;
}) {
  const { t } = useModuleTranslation(vouchersCatalog);
  return useSaveAction({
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
    success: t("vouchers.statementSentToWhatsapp"),
    onSaved: () => setWaPendingPrompt(null),
    errorTitle: t("vouchers.whatsappSendFailed"),
    onFailed: (error) => {
      if (isHandledGlobally(error)) return;
      setWaPendingPrompt(null);
    },
  });
}
