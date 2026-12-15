/**
 * Payment / Receipt voucher save mutation of pages/Vouchers.tsx (split out of
 * the page): posts or edits the voucher, or settles an FX wallet payment, then
 * refreshes the dependent queries, the WhatsApp statement prompt and the form
 * draft. An offline-queued save shows a synthetic PENDING voucher row instead.
 */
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

type FxWalletPayment = ReturnType<typeof useVoucherFxWalletPayment>;
type WalletPaymentContext = Parameters<FxWalletPayment["postWalletPayment"]>[1];
type VoucherSubmission = VoucherFormData & {
  intercompanyMirror?: IntercompanyVoucherMirror;
  localSupplierVoucher?: true;
};

/** Report families a revalued linked transport payment changes. */
const TRANSPORT_REVALUED_FAMILIES = [
  "/api/reports",
  "/api/stats",
  "/api/stock",
  "/api/sales",
  "/api/dashboard",
  "/api/accounts",
];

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
  const language = useOptionalApplicationLanguage();
  const staleEditText = language?.t("document.staleEdit") ?? applicationEnglishTranslations["document.staleEdit"];
  return useMutation({
    mutationFn: async (formData: VoucherSubmission) => {
      const isFxEurDraft = isWalletPayment && formData.optional;
      if (isWalletPayment && !formData.optional) {
        return postWalletPayment(formData, { selectedCurrency, voucherEffectiveDate, modeApiRequest });
      }
      // An Optional EUR FX payment is an off-ledger draft. Save no wallet operation
      // until the dedicated atomic draft-finalize endpoint runs.
      let draftRate: string | undefined;
      if (isFxEurDraft) {
        if (fxWalletDraft?.payoutCurrency !== "EUR") {
          throw new Error("Only direct EUR supplier FX payments can be saved as Optional");
        }
        const eur = new Decimal(fxWalletDraft.eurBalance);
        const bookUsd = new Decimal(fxWalletDraft.bookUsd);
        if (!eur.isFinite() || !bookUsd.isFinite() || eur.lte(0) || bookUsd.lte(0)) {
          throw new Error("FX agent wallet book basis is unavailable for the Optional draft");
        }
        draftRate = eur.div(bookUsd).toDecimalPlaces(10).toFixed(10);
      }
      const voucherType = activeTab === "payment" ? "Payment" : "Receipt";
      const isEditMode = !!voucherIdToEdit;
      const autoDesc = formData.notes?.trim()
        ? formData.notes.trim()
        : `${voucherType} (${formData.paymentAccountName || "—"})`;
      const payload = {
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
      if (formData.intercompanyMirror) {
        if (isEditMode)
          throw new Error("Paired vouchers must be reversed together; they cannot be edited individually.");
        // Do not queue the two-company bank/cash movement offline. Preserve a
        // stable request identity across an uncertain network outcome, and let
        // the server's existing paired-payment idempotency reject duplicates.
        const endpoint = API.vouchers.paymentReceipt.path;
        const mirroredPayload = attachAccountingRequestIdentity("POST", endpoint, {
          ...payload,
          intercompanyMirror: formData.intercompanyMirror,
        });
        const res = await apiRequestPrivileged("POST", endpoint, mirroredPayload);
        releaseAccountingRequestIdentity("POST", endpoint, mirroredPayload, true);
        return await res.json();
      }
      if (isEditMode) {
        const res = await modeApiRequest("PATCH", `${API.vouchers.root.path}/${voucherIdToEdit}/payment-receipt`, {
          ...payload,
          ...expectedVersionField(voucherIdToEdit),
        });
        return await res.json();
      } else {
        const res = await modeApiRequest("POST", API.vouchers.paymentReceipt.path, payload);
        return await res.json();
      }
    },
    onSuccess: async (data) => {
      const isEditMode = !!voucherIdToEdit;
      const mirrored = (data as { intercompanyMirrored?: boolean; paymentId?: number }).intercompanyMirrored === true;
      toast({
        title: mirrored ? "Intercompany vouchers posted together" : "Saved",
        description: mirrored
          ? "Both the linked company Receipt and Payment were committed; no second standalone voucher was created."
          : `${activeTab === "payment" ? "Payment" : "Receipt"} voucher ${isEditMode ? "updated" : "created"} successfully`,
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
          API.intercompanyContainerTrading.payments.path,
        ]) {
          void invalidateApiFamily(queryClient, family);
        }
      }
      const waPrompt = resolveWhatsAppPrompt(data);
      if (waPrompt) setWaPendingPrompt(waPrompt);
      discardPaymentDraft();
      resetWalletPayment();
      queryClient.invalidateQueries({ queryKey: ["/api/factory/fx-agent-wallets"] });
      queryClient.invalidateQueries({ queryKey: [API.factory.suppliers.path] });
      queryClient.invalidateQueries({ queryKey: ["/api/factory/net-position"] });
      queryClient.invalidateQueries({ queryKey: [API.accounts.all.path] });
      queryClient.invalidateQueries({ queryKey: [API.vouchers.root.path] });
      queryClient.invalidateQueries({ queryKey: [API.daybook.root.path] });
      queryClient.invalidateQueries({ queryKey: [API.factory.daybook.path] });
      queryClient.invalidateQueries({ queryKey: ["/api/accounts/voucher-sidebar"] });
      queryClient.invalidateQueries({ queryKey: ["/api/accounts/payables"] });
      queryClient.invalidateQueries({ queryKey: [API.suppliers.list.path] });
      queryClient.invalidateQueries({ queryKey: [API.stats.netPosition.path] });
      queryClient.invalidateQueries({ queryKey: ["/api/accounts", paymentAccountType, paymentAccountId, "balance"] });
      queryClient.invalidateQueries({ queryKey: [API.bankAccounts.list.path] });
      queryClient.invalidateQueries({ queryKey: [API.ledgerAccounts.list.path] });
      queryClient.invalidateQueries({ queryKey: ["/api/customers/stats", selectedCompany?.id] });
      queryClient.invalidateQueries({ queryKey: [API.customers.list.path, selectedCompany?.id] });
      queryClient.invalidateQueries({ queryKey: [API.stats.netProfit.path] });
      if (isEditMode) {
        invalidateContainerLandedCostQueries();
        if (data?.transportRevalued) {
          for (const path of TRANSPORT_REVALUED_FAMILIES) void invalidateApiFamily(queryClient, path);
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
    },
    onError: (error: ClientErrorLike, formData: VoucherFormData) => {
      if (error.name === "OfflineQueued") {
        const voucherType = activeTab === "payment" ? "Payment" : "Receipt";
        const syntheticVoucher = {
          id: -Date.now(),
          voucherNumber: "PENDING",
          voucherType,
          voucherDate: format(formData.voucherDate, "yyyy-MM-dd"),
          description: formData.notes || `${voucherType} (pending sync)`,
          totalAmount: formData.entries
            .filter((e) => parseFloat(e.amount || "0") > 0)
            .reduce((sum: number, e) => sum + parseFloat(e.amount || "0"), 0)
            .toFixed(2),
          optional: formData.optional || false,
          createdAt: new Date().toISOString(),
        };
        queryClient.setQueriesData({ queryKey: [API.vouchers.root.path] }, (old) =>
          Array.isArray(old) ? [syntheticVoucher, ...old] : old
        );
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
        title: "Save failed",
        description: isStaleDocumentError(error)
          ? staleEditText
          : error.message || `Failed to ${voucherIdToEdit ? "update" : "create"} voucher`,
        variant: "destructive",
      });
    },
  });
}
