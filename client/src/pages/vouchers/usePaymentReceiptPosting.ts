// Posting a Payment/Receipt voucher: intercompany pairing, FX-wallet settlement, the save
// mutation and the submit rules, plus print and export.
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { voucherMoney, walletMoney } from "./voucherMoney";
import type { Dispatch, RefObject, SetStateAction } from "react";
import { format } from "date-fns";
import { useReactToPrint } from "react-to-print";
import type { CombinedAccount } from "@/components/AccountAutocomplete";
import type { toast as showToast } from "@/hooks/use-toast";
import type { WhatsAppPromptState } from "@/lib/whatsapp-prompt";
import { exportVoucherHelper } from "./voucherActions";
import type { VoucherFormData } from "./voucherTypes";
import { useNormalIntercompanyVoucher } from "./useNormalIntercompanyVoucher";
import { useVoucherFxWalletPayment } from "./useVoucherFxWalletPayment";
import { useVoucherSaveMutation } from "./useVoucherSaveMutation";
import { submitPaymentReceipt } from "./paymentReceiptSubmission";
import type { PaymentReceiptForm } from "./usePaymentReceiptForm";
import type { PaymentReceiptEditor } from "./paymentReceiptEditorTypes";
import type { VoucherWorkspaceShell } from "./useVoucherWorkspaceShell";

/** Print and export: a wallet payment in its payout currency, any other voucher in the one it posts in. */
function paperOutput(
  f: PaymentReceiptForm,
  activeTab: string,
  toast: typeof showToast,
  isWalletPayment: boolean,
  payout: "EUR" | "USD"
): Pick<PaymentReceiptEditor["output"], "formatAmount" | "exportVoucher"> {
  const money = isWalletPayment ? walletMoney(payout) : voucherMoney(f.postingCurrency, f.postingRate);
  return {
    formatAmount: money.format,
    exportVoucher: (detailed) =>
      void exportVoucherHelper({ formData: f.form.getValues(), activeTab, toast, detailed, currency: money.currency }),
  };
}

export interface PaymentReceiptPostingInput {
  shell: VoucherWorkspaceShell;
  form: PaymentReceiptForm;
  paymentAccount: { id: number; type: string };
  payFromAccounts: CombinedAccount[];
  rate: Pick<PaymentReceiptEditor["rate"], "selectedCurrency" | "effectiveDate">;
  printRef: RefObject<HTMLDivElement | null>;
  toast: typeof showToast;
  setWhatsAppPrompt: Dispatch<SetStateAction<WhatsAppPromptState>>;
}

function allowsPropertiesReceipt(shell: VoucherWorkspaceShell): boolean {
  return (
    shell.isPropertiesCompany &&
    shell.activeTab === "receipt" &&
    !shell.isPOS &&
    !shell.voucherIdToEdit &&
    hasRolePermission(shell.selectedCompany?.role, "company.privileged")
  );
}

export function usePaymentReceiptPosting(input: PaymentReceiptPostingInput): Pick<
  PaymentReceiptEditor,
  "fx" | "intercompanyDetails" | "submit" | "output"
> & {
  paymentPayFromAccounts: PaymentReceiptEditor["accounts"]["paymentPayFrom"];
} {
  const { shell, form: f, toast } = input;
  const { selectedCompany, isPOS, activeTab, voucherIdToEdit } = shell;
  const { form } = f;
  // Normal Payment/Receipt detects only verified intercompany account IDs.
  // Any paired posting uses the existing atomic, two-company service.
  const propertiesReceipt = allowsPropertiesReceipt(shell);
  const normalIntercompany = useNormalIntercompanyVoucher({
    companyId: selectedCompany?.id ?? 0,
    allowLocalSupplierVouchers:
      !isPOS && !!selectedCompany && (!selectedCompany.companyType || selectedCompany.companyType === "erp"),
    propertiesReceipt,
    allowPairedReceipt: shell.canUseIntercompanyVouchers,
    enabled:
      (propertiesReceipt || shell.canUseIntercompanyVouchers) &&
      !isPOS &&
      !voucherIdToEdit &&
      (activeTab === "payment" || activeTab === "receipt"),
    voucherType: activeTab === "receipt" ? "Receipt" : "Payment",
    paymentAccountType: input.paymentAccount.type,
    paymentAccountId: input.paymentAccount.id,
    entries: f.entries,
  });

  const wallet = useVoucherFxWalletPayment({
    selectedCompany,
    isFactoryMode: shell.isFactoryMode,
    isFactoryCompany: shell.isFactoryCompany,
    isPOS,
    activeTab,
    voucherIdToEdit,
    paymentAccountType: input.paymentAccount.type,
    paymentAccountId: input.paymentAccount.id,
    entries: f.entries,
    form,
    payFromAccounts: input.payFromAccounts,
  });
  const { isWalletPayment, selectedFxWallet } = wallet;

  const saveMutation = useVoucherSaveMutation({
    activeTab,
    voucherIdToEdit,
    isWalletPayment,
    fxWalletDraft:
      isWalletPayment && selectedFxWallet
        ? {
            eurBalance: selectedFxWallet.state.eur,
            bookUsd: selectedFxWallet.state.totalBookUsd,
            payoutCurrency: wallet.fxPayoutCurrency,
          }
        : null,
    postWalletPayment: wallet.postWalletPayment,
    resetWalletPayment: wallet.resetWalletPayment,
    selectedCurrency: input.rate.selectedCurrency,
    voucherEffectiveDate: input.rate.effectiveDate,
    modeApiRequest: shell.modeApiRequest,
    paymentPostingCurrency: f.postingCurrency,
    paymentPostingRate: f.postingRate,
    paymentAccountType: input.paymentAccount.type,
    paymentAccountId: input.paymentAccount.id,
    selectedCompany,
    modePrefix: shell.modePrefix,
    setLocation: shell.setLocation,
    form,
    toast,
    setWaPendingPrompt: input.setWhatsAppPrompt,
    discardPaymentDraft: f.draft.discard,
  });

  const handlePrint = useReactToPrint({
    contentRef: input.printRef,
    documentTitle: `${activeTab === "payment" ? "Payment" : "Receipt"}-Voucher-${format(form.watch("voucherDate"), "yyyy-MM-dd")}`,
  });

  const onSubmit = (data: VoucherFormData) =>
    submitPaymentReceipt(data, {
      isWalletPayment,
      postingCurrency: f.postingCurrency,
      postingRate: f.postingRate,
      buildIntercompanyMirror: normalIntercompany.buildMirror,
      localSupplierVoucher: !!normalIntercompany.localSupplierVoucher,
      confirmWalletPayment: (entries) => wallet.confirmWalletPayment(entries, toast),
      toast,
      save: (payload) =>
        saveMutation.mutate({
          ...payload,
          ...(normalIntercompany.localReceiptId ? { localReceiptId: normalIntercompany.localReceiptId } : {}),
        }),
    });

  return {
    paymentPayFromAccounts: wallet.paymentPayFromAccounts,
    fx: {
      fxWallet: selectedFxWallet,
      fxWalletsLoading: wallet.fxWalletsLoading && shell.isFactoryMode,
      fxPaymentRate: wallet.fxPaymentRate,
      onFxPaymentRateChange: wallet.setFxPaymentRate,
      fxPayoutCurrency: wallet.fxPayoutCurrency,
      fxSupplierEurBalance: wallet.fxSupplierId ? wallet.fxSupplierEurBalance : null,
      fxSupplierEurBasis: wallet.fxSupplierEurBasis,
      fxSupplierBalanceLoading: wallet.fxSupplierBalanceLoading,
      onFxPayoutCurrencyChange: wallet.changeFxPayoutCurrency,
    },
    intercompanyDetails: normalIntercompany.details,
    submit: { onSubmit, isPending: saveMutation.isPending },
    output: {
      printRef: input.printRef,
      print: handlePrint,
      ...paperOutput(f, activeTab, toast, isWalletPayment, wallet.fxPayoutCurrency),
    },
  };
}
