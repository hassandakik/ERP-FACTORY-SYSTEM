/**
 * Payment / Receipt voucher save mutation of pages/Vouchers.tsx (split out of
 * the page): posts or edits the voucher, or settles an FX wallet payment, then
 * refreshes the dependent queries, the WhatsApp statement prompt and the form
 * draft. Local entries appear only in the offline queue until the server posts them.
 */
import { OFFLINE_MODE_ENABLED } from "@/lib/featureFlags";
import { isKnownOffline } from "@/lib/offline/connectivityState";
import type { Dispatch, SetStateAction } from "react";
import { useMutation } from "@tanstack/react-query";
import { format } from "date-fns";
import Decimal from "decimal.js";
import type { UseFormReturn } from "react-hook-form";
import type { ClientErrorLike } from "@/lib/clientError";
import { apiRequestPrivileged, queryClient, invalidateContainerLandedCostQueries } from "@/lib/queryClient";
import { attachAccountingRequestIdentity, releaseAccountingRequestIdentity } from "@/lib/accountingRequestIdentity";
import { invalidateApiFamily } from "@/lib/frontendDataArchitecture";
import type { IntercompanyVoucherMirror } from "./useNormalIntercompanyVoucher";
import { resolveWhatsAppPrompt, type WhatsAppPromptState } from "@/lib/whatsapp-prompt";
import type { getApiRequest } from "@/lib/factoryApi";
import type { useToast } from "@/hooks/use-toast";
import type { useVoucherFxWalletPayment } from "@/pages/vouchers/useVoucherFxWalletPayment";
import type { VoucherFormData } from "@/pages/vouchers/voucherTypes";
import { expectedVersionField, isStaleDocumentError } from "@/lib/voucherEditVersion";
import { useOptionalApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { applicationEnglishTranslations } from "@/i18n/applicationTranslations";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog, vouchersText } from "@/i18n/catalog/vouchers";

type FxWalletPayment = ReturnType<typeof useVoucherFxWalletPayment>;
type WalletPaymentContext = Parameters<FxWalletPayment["postWalletPayment"]>[1];
type VoucherSubmission = VoucherFormData & {
  intercompanyMirror?: IntercompanyVoucherMirror;
  localSupplierVoucher?: true;
  localReceiptId?: number;
};

function invalidateVoucherSaveQueries(
  paymentAccountType: string,
  paymentAccountId: number,
  companyId: number | undefined
) {
  void queryClient.invalidateQueries({ queryKey: ["/api/factory/fx-agent-wallets"] });
  void queryClient.invalidateQueries({ queryKey: [API.factory.suppliers.path] });
  void queryClient.invalidateQueries({ queryKey: ["/api/factory/net-position"] });
  void queryClient.invalidateQueries({ queryKey: [API.accounts.all.path] });
  void queryClient.invalidateQueries({ queryKey: [API.vouchers.root.path] });
  void queryClient.invalidateQueries({ queryKey: [API.daybook.root.path] });
  void queryClient.invalidateQueries({ queryKey: [API.factory.daybook.path] });
  void queryClient.invalidateQueries({ queryKey: ["/api/accounts/voucher-sidebar"] });
  void queryClient.invalidateQueries({ queryKey: ["/api/accounts/payables"] });
  void queryClient.invalidateQueries({ queryKey: [API.suppliers.list.path] });
  void queryClient.invalidateQueries({ queryKey: ["/api/stats/net-position"] });
  void queryClient.invalidateQueries({
    queryKey: ["/api/accounts", paymentAccountType, paymentAccountId, "balance"],
  });
  void queryClient.invalidateQueries({ queryKey: [API.bankAccounts.list.path] });
  void queryClient.invalidateQueries({ queryKey: [API.ledgerAccounts.list.path] });
  void queryClient.invalidateQueries({ queryKey: ["/api/customers/stats", companyId] });
  void queryClient.invalidateQueries({ queryKey: [API.customers.list.path, companyId] });
  void queryClient.invalidateQueries({ queryKey: ["/api/stats/net-profit"] });
}

export function useVoucherSaveMutation({
  activeTab,
  voucherIdToEdit,
  isWalletPayment,
  fxWalletDraft,
  postWalletPayment,
  resetWalletPayment,
  selectedCurrency,
  voucherEffectiveDate,
  modeApiRequest,
  paymentPostingCurrency,
  paymentPostingRate,
  paymentAccountType,
  paymentAccountId,
  selectedCompany,
  modePrefix,
  setLocation,
  form,
  toast,
  setWaPendingPrompt,
  discardPaymentDraft,
}: {
  activeTab: string;
  voucherIdToEdit: number | null;
  isWalletPayment: boolean;
  fxWalletDraft: { eurBalance: string; bookUsd: string; payoutCurrency: "EUR" | "USD" } | null;
  postWalletPayment: FxWalletPayment["postWalletPayment"];
  resetWalletPayment: FxWalletPayment["resetWalletPayment"];
  selectedCurrency: WalletPaymentContext["selectedCurrency"];
  voucherEffectiveDate: string;
  modeApiRequest: ReturnType<typeof getApiRequest>;
  paymentPostingCurrency: string;
  paymentPostingRate: number | null | undefined;
  paymentAccountType: string;
  paymentAccountId: number;
  selectedCompany: { id: number } | null | undefined;
  modePrefix: string;
  setLocation: (path: string) => void;
  form: UseFormReturn<VoucherFormData>;
  toast: ReturnType<typeof useToast>["toast"];
  setWaPendingPrompt: Dispatch<SetStateAction<WhatsAppPromptState>>;
  discardPaymentDraft: () => void;
}) {
  const { t: mt } = useModuleTranslation(vouchersCatalog);
  const language = useOptionalApplicationLanguage();
  const staleEditText = language?.t("document.staleEdit") ?? applicationEnglishTranslations["document.staleEdit"];
  return useMutation({
    networkMode: OFFLINE_MODE_ENABLED ? "always" : "online",
    mutationFn: async (formData: VoucherSubmission) => {
      assertVoucherConnection(formData, voucherIdToEdit, isWalletPayment);
      const isFxEurDraft = isWalletPayment && formData.optional;
      if (isWalletPayment && !formData.optional) {
        return postWalletPayment(formData, { selectedCurrency, voucherEffectiveDate, modeApiRequest });
      }
      // An Optional EUR FX payment is an off-ledger draft. Save no wallet operation
      // until the dedicated atomic draft-finalize endpoint runs.
      const draftRate = optionalWalletDraftRate(fxWalletDraft, isFxEurDraft);
      const voucherType = activeTab === "payment" ? "Payment" : "Receipt";
      const isEditMode = !!voucherIdToEdit;
      const autoDesc = formData.notes?.trim()
        ? formData.notes.trim()
        : `${voucherType} (${formData.paymentAccountName || "—"})`;

      const payload = buildVoucherPayload();
      if (formData.intercompanyMirror || formData.localReceiptId) {
        if (isEditMode) throw new Error(mt("vouchers.pairedVouchersMustBe"));
        // Do not queue the two-company bank/cash movement offline. Preserve a
        // stable request identity across an uncertain network outcome, and let
        // the server's existing paired-payment idempotency reject duplicates.
        const endpoint = "/api/vouchers/payment-receipt";
        const mirroredPayload = attachAccountingRequestIdentity("POST", endpoint, {
          ...payload,
          ...(formData.localReceiptId ? { localReceiptId: formData.localReceiptId } : {}),
          intercompanyMirror: formData.intercompanyMirror,
        });
        const res = await apiRequestPrivileged("POST", endpoint, mirroredPayload);
        releaseAccountingRequestIdentity("POST", endpoint, mirroredPayload, true);
        return await res.json();
      }
      if (isEditMode) {
        const res = await modeApiRequest("PATCH", `/api/vouchers/${voucherIdToEdit}/payment-receipt`, {
          ...payload,
          ...expectedVersionField(voucherIdToEdit),
        });
        return await res.json();
      } else {
        const res = await modeApiRequest("POST", "/api/vouchers/payment-receipt", payload);
        return await res.json();
      }

      function buildVoucherPayload() {
        return {
          voucherType,
          voucherDate: format(formData.voucherDate, "yyyy-MM-dd"),
          paymentAccountType: formData.paymentAccountType,
          paymentAccountId: formData.paymentAccountId,
          paymentAccountName: formData.paymentAccountName,
          paymentAccountNarration: formData.paymentAccountNarration,
          entries: formData.entries,
          ...(formData.localSupplierVoucher ? { localSupplierVoucher: true } : {}),
          notes: autoDesc,
          optional: formData.optional,
          ...(isFxEurDraft ? { fxWalletDraft: true } : {}),
          currency: isFxEurDraft ? "EUR" : paymentPostingCurrency,
          exchangeRate: isFxEurDraft ? draftRate : paymentPostingRate ? paymentPostingRate.toString() : undefined,
          effectiveDate: voucherEffectiveDate || null,
        };
      }
    },
    onSuccess: async (data) => {
      const isEditMode = !!voucherIdToEdit;
      const mirrored = (data as { intercompanyMirrored?: boolean; paymentId?: number }).intercompanyMirrored === true;
      toast({
        title: mirrored ? mt("vouchers.intercompanyVouchersPostedToge") : mt("vouchers.saved"),
        description: mirrored ? mt("vouchers.bothTheLinkedCompany") : savedMessage(activeTab === "payment", isEditMode),
      });
      if (mirrored) {
        for (const family of [
          API.vouchers.root.path,
          "/api/accounts",
          API.bankAccounts.list.path,
          API.ledgerAccounts.list.path,
          API.suppliers.list.path,
          API.daybook.root.path,
          "/api/net-position",
          "/api/intercompany-container-trading/payments",
        ]) {
          void invalidateApiFamily(queryClient, family);
        }
      }
      const waPrompt = resolveWhatsAppPrompt(data);
      if (waPrompt) setWaPendingPrompt(waPrompt);
      discardPaymentDraft();
      resetWalletPayment();
      invalidateVoucherSaveQueries(paymentAccountType, paymentAccountId, selectedCompany?.id);

      invalidateEditedContainer();

      function invalidateEditedContainer() {
        if (isEditMode) {
          invalidateContainerLandedCostQueries();
          if (data?.transportRevalued) {
            for (const family of Object.values(API.revaluedReadFamilies))
              void invalidateApiFamily(queryClient, family.path);
          }
          setLocation(`${modePrefix}/daybook`);
        } else {
          form.reset({
            paymentAccountType: "ledger",
            paymentAccountId: 0,
            paymentAccountName: "",
            voucherDate: new Date(),
            entries: [{ accountType: "ledger", accountId: 0, accountName: "", amount: "" }],
            paymentAccountNarration: "",
            notes: "",
            optional: false,
          });
        }
      }
    },
    onError: (error: ClientErrorLike) => {
      if (error.name === "OfflineQueued") {
        // A local reference must never enter a posted voucher query or its totals.
        discardPaymentDraft();
        form.reset({
          paymentAccountType: "ledger",
          paymentAccountId: 0,
          paymentAccountName: "",
          voucherDate: new Date(),
          entries: [{ accountType: "ledger", accountId: 0, accountName: "", amount: "" }],
          paymentAccountNarration: "",
          notes: "",
          optional: false,
        });
        return;
      }
      if ((error as { _handledGlobally?: boolean })._handledGlobally) return;
      toast({
        title: mt("vouchers.saveFailed"),
        description: isStaleDocumentError(error)
          ? staleEditText
          : error.message || mt(voucherIdToEdit ? "vouchers.updateVoucherFailed" : "vouchers.createVoucherFailed"),
        variant: "destructive",
      });
    },
  });
}

function optionalWalletDraftRate(
  fxWalletDraft: { eurBalance: string; bookUsd: string; payoutCurrency: "EUR" | "USD" } | null,
  isFxEurDraft: boolean
) {
  let draftRate: string | undefined;
  if (isFxEurDraft) {
    if (fxWalletDraft?.payoutCurrency !== "EUR") {
      throw new Error(vouchersText("vouchers.onlyDirectEurSupplier"));
    }
    const eur = new Decimal(fxWalletDraft.eurBalance);
    const bookUsd = new Decimal(fxWalletDraft.bookUsd);
    if (!eur.isFinite() || !bookUsd.isFinite() || eur.lte(0) || bookUsd.lte(0)) {
      throw new Error(vouchersText("vouchers.fxAgentWalletBook"));
    }
    draftRate = eur.div(bookUsd).toDecimalPlaces(10).toFixed(10);
  }
  return draftRate;
}

function assertVoucherConnection(
  formData: VoucherSubmission,
  voucherIdToEdit: number | null,
  isWalletPayment: boolean
) {
  if (
    OFFLINE_MODE_ENABLED &&
    isKnownOffline() &&
    (voucherIdToEdit ||
      isWalletPayment ||
      formData.intercompanyMirror ||
      formData.localReceiptId ||
      formData.localSupplierVoucher)
  ) {
    throw new Error(vouchersText("vouchers.reconnectToEditA"));
  }
}

function savedMessage(payment: boolean, edited: boolean): string {
  if (payment) return vouchersText(edited ? "vouchers.paymentVoucherUpdated" : "vouchers.paymentVoucherCreated");
  return vouchersText(edited ? "vouchers.receiptVoucherUpdated" : "vouchers.receiptVoucherCreated");
}
