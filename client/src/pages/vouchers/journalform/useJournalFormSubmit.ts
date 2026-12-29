// Extracted from ./useJournalFormModel.tsx to keep that module under the source-size cap.
import { useMutation } from "@tanstack/react-query";
import { OFFLINE_MODE_ENABLED } from "@/lib/featureFlags";
import { format } from "date-fns";
import { resolveWhatsAppPrompt } from "@/lib/whatsapp-prompt";
import { keyStartsWith, queryClient } from "@/lib/queryClient";
import type { JournalFormData } from "./types";
import { confirmAction } from "@/components/ConfirmHost";
import { expectedVersionField, isStaleDocumentError } from "@/lib/voucherEditVersion";
import { useOptionalApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { applicationEnglishTranslations } from "@/i18n/applicationTranslations";
import {
  emptyJournal,
  errorMessage,
  isGloballyHandled,
  isOfflineQueued,
  useJournalFormState,
} from "./useJournalFormState";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { exportJournalVoucher } from "./exportJournalVoucher";
import { vouchersCatalog } from "@/i18n/catalog/vouchers";
import { useSaveAction } from "@/hooks/use-save-action";
import { isHandledGlobally } from "@/lib/saveErrorToast";

export function useJournalFormSubmit({
  appMode,
  discardJournalDraft,
  journalEffectiveDate,
  journalForm,
  modeApiRequest,
  modePrefix,
  money,
  postingRate,
  selectedCompany,
  setLocation,
  setWaPendingPrompt,
  toast,
  totalCredit,
  totalDebit,
  voucherIdToEdit,
}: Pick<
  Awaited<ReturnType<typeof useJournalFormState>>,
  | "appMode"
  | "discardJournalDraft"
  | "journalEffectiveDate"
  | "journalForm"
  | "modeApiRequest"
  | "modePrefix"
  | "money"
  | "postingRate"
  | "selectedCompany"
  | "setLocation"
  | "setWaPendingPrompt"
  | "toast"
  | "totalCredit"
  | "totalDebit"
  | "voucherIdToEdit"
>) {
  const { t: mt } = useModuleTranslation(vouchersCatalog);
  const language = useOptionalApplicationLanguage();
  const staleEditText = language?.t("document.staleEdit") ?? applicationEnglishTranslations["document.staleEdit"];
  const journalMutation = useMutation({
    networkMode: OFFLINE_MODE_ENABLED ? "always" : "online",
    mutationFn: async (formData: JournalFormData) => {
      const payload = {
        voucherDate: format(formData.voucherDate, "yyyy-MM-dd"),
        entries: formData.entries.filter((entry) => entry.accountId > 0),
        notes: formData.notes,
        optional: formData.optional,
        currency: money.currency,
        exchangeRate: postingRate ? postingRate.toString() : undefined,
        effectiveDate: journalEffectiveDate || null,
      };
      if (voucherIdToEdit) {
        const edit = { ...payload, ...expectedVersionField(voucherIdToEdit) };
        return (await modeApiRequest("PATCH", `/api/vouchers/${voucherIdToEdit}/journal`, edit)).json();
      }
      try {
        return (await modeApiRequest("POST", "/api/vouchers/journal", payload)).json();
      } catch (error: unknown) {
        // Phase 22 (B), D6: a Golden Coast owner withdrawal is posted as its
        // template only when the user confirms it (OK); Cancel posts it as entered.
        if ((error as { code?: unknown } | null)?.code !== "GC_OWNER_WITHDRAWAL_TEMPLATE_CONFIRM") throw error;
        const useTemplate = await confirmAction({
          title: mt("vouchers.postAsOwnerWithdrawal"),
          description: errorMessage(error, ""),
          confirmText: mt("vouchers.useTemplate"),
          cancelText: mt("vouchers.postAsEntered"),
        });
        const confirmed = { ...payload, goldenCoastOwnerWithdrawalTemplate: useTemplate };
        return (await modeApiRequest("POST", "/api/vouchers/journal", confirmed)).json();
      }
    },
    onSuccess: async (data: unknown) => {
      const editing = !!voucherIdToEdit;
      toast({
        title: mt("vouchers.saved"),
        description: mt(editing ? "vouchers.journalVoucherUpdated" : "vouchers.journalVoucherCreated"),
      });
      const prompt = resolveWhatsAppPrompt(data);
      if (prompt) setWaPendingPrompt(prompt);
      void discardJournalDraft();
      void queryClient.invalidateQueries({ queryKey: [API.vouchers.root.path] });
      void queryClient.invalidateQueries({ queryKey: [API.daybook.root.path] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.daybook.path] });
      void queryClient.invalidateQueries({ queryKey: ["/api/accounts/voucher-sidebar"] });
      void queryClient.invalidateQueries({ queryKey: [API.bankAccounts.list.path] });
      void queryClient.invalidateQueries({ queryKey: [API.ledgerAccounts.list.path] });
      void queryClient.invalidateQueries({ queryKey: ["/api/customers/stats", selectedCompany?.id] });
      void queryClient.invalidateQueries({ queryKey: [API.customers.list.path, selectedCompany?.id] });
      void queryClient.invalidateQueries({ queryKey: ["/api/stats/net-profit"] });
      void queryClient.invalidateQueries({ predicate: keyStartsWith("/api/factory/customers/") });
      void queryClient.invalidateQueries({ queryKey: [API.factory.customers.path] });
      void queryClient.invalidateQueries({ predicate: keyStartsWith(API.factory.customerOrders.path) });
      if (editing) setLocation(`${modePrefix}/daybook`);
      else journalForm.reset(emptyJournal());
    },
    onError: (error: unknown) => {
      if (isOfflineQueued(error)) {
        // Pending journals belong in the encrypted queue, not posted
        // voucher queries or ledger balances. No receipt before cloud apply.
        void discardJournalDraft();
        journalForm.reset(emptyJournal());
        return;
      }
      if (isGloballyHandled(error)) return;
      toast({
        title: mt("vouchers.saveFailed"),
        description: isStaleDocumentError(error)
          ? staleEditText
          : errorMessage(error, mt(voucherIdToEdit ? "vouchers.updateJournalFailed" : "vouchers.createJournalFailed")),
        variant: "destructive",
      });
    },
  });

  const sendWaStatementMutation = useSaveAction({
    mutationFn: async ({
      accountId,
      accountType,
      month,
    }: NonNullable<import("@/lib/whatsapp-prompt").WhatsAppPromptState>) => {
      const url =
        appMode === "factory"
          ? `/api/factory/accounts/${accountId}/send-statement-whatsapp`
          : `/api/accounts/${accountId}/send-statement-whatsapp`;
      const response = await modeApiRequest("POST", url, { month, ...(accountType ? { accountType } : {}) });
      const json = (await response.json()) as { message?: string };
      if (!response.ok) throw new Error(json.message || mt("vouchers.failedToSendWhatsapp"));
      return json;
    },
    success: mt("vouchers.statementSentToWhatsapp"),
    onSaved: () => setWaPendingPrompt(null),
    errorTitle: mt("vouchers.whatsappSendFailed"),
    errorText: (error) => errorMessage(error, mt("vouchers.failedToSendWhatsapp")),
    onFailed: (error) => {
      if (isHandledGlobally(error)) return;
      setWaPendingPrompt(null);
    },
  });

  const handleExportJournalVoucher = (detailed: boolean) =>
    exportJournalVoucher({ detailed, formData: journalForm.getValues(), currency: money.currency, toast });

  const onJournalSubmit = async (data: JournalFormData) => {
    const validEntries = data.entries.filter((entry) => entry.accountId > 0 && parseFloat(entry.amount) > 0);
    if (!validEntries.length) {
      toast({
        title: mt("vouchers.validationError"),
        description: mt("vouchers.pleaseAddAtLeast"),
        variant: "destructive",
      });
      return;
    }
    if (!validEntries.some((entry) => entry.type === "DR") || !validEntries.some((entry) => entry.type === "CR")) {
      toast({
        title: mt("vouchers.validationError"),
        description: mt("vouchers.journalMustHaveBoth"),
        variant: "destructive",
      });
      return;
    }
    if (Math.abs(totalDebit - totalCredit) > 0.01) {
      toast({
        title: mt("vouchers.validationError"),
        description: mt("vouchers.debitsMustEqualCredits", {
          totalDebit: money.format(totalDebit),
          totalCredit: money.format(totalCredit),
        }),
        variant: "destructive",
      });
      return;
    }
    if (money.currency === "ZMW" && (!postingRate || !Number.isFinite(postingRate) || postingRate <= 0)) {
      toast({
        title: mt("vouchers.approvedHistoricalUsdZmw"),
        description: mt("vouchers.selectAVoucherDate"),
        variant: "destructive",
      });
      return;
    }
    journalMutation.mutate(data);
  };
  return { handleExportJournalVoucher, journalMutation, onJournalSubmit, sendWaStatementMutation };
}
