/**
 * Payment / Receipt voucher save mutation of pages/Vouchers.tsx (split out of
 * the page): posts or edits the voucher, or settles an FX wallet payment, then
 * refreshes the dependent queries, the WhatsApp statement prompt and the form
 * draft. Local entries appear only in the offline queue until the server posts them.
 */
import { OFFLINE_MODE_ENABLED } from "@/lib/featureFlags";
import { isKnownOffline } from "@/lib/offline/connectivityState";
import type { Dispatch, SetStateAction } from "react";
import { useSaveAction } from "@/hooks/use-save-action";
import { format } from "date-fns";
import Decimal from "decimal.js";
import type { UseFormReturn } from "react-hook-form";
import { apiRequestPrivileged, queryClient, invalidateContainerLandedCostQueries } from "@/lib/queryClient";
import { attachAccountingRequestIdentity, releaseAccountingRequestIdentity } from "@/lib/accountingRequestIdentity";
import { invalidateApiFamily } from "@/lib/frontendDataArchitecture";
import type { IntercompanyVoucherMirror } from "./useNormalIntercompanyVoucher";
import { resolveWhatsAppPrompt, type WhatsAppPromptState } from "@/lib/whatsapp-prompt";
import type { getApiRequest } from "@/lib/factoryApi";
import type { useVoucherFxWalletPayment } from "@/pages/vouchers/useVoucherFxWalletPayment";
import type { VoucherFormData } from "@/pages/vouchers/voucherTypes";
import { expectedVersionField } from "@/lib/voucherEditVersion";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog, vouchersText } from "@/i18n/catalog/vouchers";
import { refreshLists } from "@/lib/refreshGroups";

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
  refreshLists([
    ["/api/factory/fx-agent-wallets"],
    [API.factory.suppliers.path],
    ["/api/factory/net-position"],
    [API.accounts.all.path],
    [API.vouchers.root.path],
    [API.daybook.root.path],
    [API.factory.daybook.path],
    ["/api/accounts/voucher-sidebar"],
    ["/api/accounts/payables"],
    [API.suppliers.list.path],
    ["/api/stats/net-position"],
    ["/api/accounts", paymentAccountType, paymentAccountId, "balance"],
    [API.bankAccounts.list.path],
    [API.ledgerAccounts.list.path],
    ["/api/customers/stats", companyId],
    [API.customers.list.path, companyId],
    ["/api/stats/net-profit"],
  ]);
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
  setWaPendingPrompt: Dispatch<SetStateAction<WhatsAppPromptState>>;
  discardPaymentDraft: () => void;
}) {
  const { t: mt } = useModuleTranslation(vouchersCatalog);
  return useSaveAction({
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
    success: (data) =>
      isMirrored(data)
        ? {
            title: mt("vouchers.intercompanyVouchersPostedToge"),
            description: mt("vouchers.bothTheLinkedCompany"),
          }
        : { title: mt("vouchers.saved"), description: savedMessage(activeTab === "payment", !!voucherIdToEdit) },
    onSaved: (data) => {
      const isEditMode = !!voucherIdToEdit;
      if (isMirrored(data)) {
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
          form.reset(emptyVoucher());
        }
      }
    },
    onFailed: (error) => {
      if (error.name !== "OfflineQueued") return;
      // A local reference must never enter a posted voucher query or its totals.
      discardPaymentDraft();
      form.reset(emptyVoucher());
    },
    errorTitle: (error) => (error.name === "OfflineQueued" ? undefined : mt("vouchers.saveFailed")),
    errorFallback: mt(voucherIdToEdit ? "vouchers.updateVoucherFailed" : "vouchers.createVoucherFailed"),
  });
}

/** Both linked companies got their voucher from this save. */
const isMirrored = (data: unknown) => (data as { intercompanyMirrored?: boolean }).intercompanyMirrored === true;

const emptyVoucher = (): VoucherFormData => ({
  paymentAccountType: "ledger",
  paymentAccountId: 0,
  paymentAccountName: "",
  voucherDate: new Date(),
  entries: [{ accountType: "ledger", accountId: 0, accountName: "", amount: "" }],
  paymentAccountNarration: "",
  notes: "",
  optional: false,
});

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
