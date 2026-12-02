/**
 * FX agent wallet payments for the Payment voucher (b0de355, #2404, #2405):
 * a Pay From ledger can be an FX agent whose balance is native EUR. Paying
 * from it posts one atomic settlement (Payment voucher + EUR wallet movement)
 * instead of the generic USD voucher. Extracted from pages/Vouchers.tsx.
 */
import { useEffect, useMemo } from "react";
import type { UseFormReturn } from "react-hook-form";
import Decimal from "decimal.js";
import { confirmAction } from "@/components/ConfirmHost";
import { format } from "date-fns";
import type { CombinedAccount } from "@/components/AccountAutocomplete";
import type { VoucherFormData } from "@/pages/vouchers/voucherTypes";
import { useVoucherFxWallets } from "./useVoucherFxWallets";
import { useVoucherFxWalletSelection } from "./useVoucherFxWalletSelection";

type ApiRequest = (method: string, url: string, body?: unknown) => Promise<Response>;
type Toast = (options: { title: string; description?: string; variant?: "destructive" }) => unknown;

export function useVoucherFxWalletPayment({
  selectedCompany,
  isFactoryMode,
  isFactoryCompany,
  isPOS,
  activeTab,
  voucherIdToEdit,
  paymentAccountType,
  paymentAccountId,
  entries,
  form,
  payFromAccounts,
}: {
  selectedCompany: { id: number } | null | undefined;
  isFactoryMode: boolean;
  isFactoryCompany: boolean;
  isPOS: boolean;
  activeTab: string;
  voucherIdToEdit: number | null;
  paymentAccountType: string;
  paymentAccountId: number;
  entries: VoucherFormData["entries"];
  form: UseFormReturn<VoucherFormData>;
  payFromAccounts: CombinedAccount[];
}) {
  const fxWalletData = useVoucherFxWallets(selectedCompany, isFactoryMode, isFactoryCompany, isPOS);
  const {
    fxPaymentRate,
    setFxPaymentRate,
    fxCurrencyOverride,
    setFxCurrencyOverride,
    fxPaymentRequestRef,
    fxWallets,
    fxWalletsLoading,
  } = fxWalletData;
  const fxSelection = useVoucherFxWalletSelection(
    { fxWallets },
    activeTab,
    voucherIdToEdit,
    paymentAccountType,
    paymentAccountId,
    entries,
    selectedCompany,
    isFactoryMode,
    isPOS
  );
  const {
    selectedFxWallet,
    fxSelectedBeneficiary,
    fxSupplierId,
    fxSupplierBalance,
    fxSupplierBalancePending,
    fxSupplierBalanceError,
  } = fxSelection;
  const fxSupplierEurBalance = fxSupplierBalance?.fxEurPayable?.eligible
    ? Math.max(0, Number(fxSupplierBalance.fxEurPayable.balance))
    : null;
  const fxSupplierEurBasis = fxSupplierBalance?.fxEurPayable?.basis ?? null;
  const fxBeneficiaryKey = `${selectedCompany?.id}:${fxSelectedBeneficiary?.accountType}:${fxSelectedBeneficiary?.accountId}`;
  const fxPayoutCurrency: "EUR" | "USD" =
    fxCurrencyOverride?.beneficiary === fxBeneficiaryKey
      ? fxCurrencyOverride.currency
      : fxSupplierId && fxSupplierEurBalance !== null && fxSupplierEurBalance > 0
        ? "EUR"
        : "USD";
  const fxSupplierBalanceLoading = !!fxSupplierId && (fxSupplierBalancePending || fxSupplierBalanceError);
  // When an async currency lookup changes the payout from USD to EUR, never
  // silently reinterpret an amount typed while the lookup was loading.
  useEffect(() => {
    if (!fxSupplierId || !fxSupplierBalance?.fxEurPayable || fxCurrencyOverride?.beneficiary === fxBeneficiaryKey)
      return;
    if (Number(form.getValues("entries.0.amount") || 0) > 0) {
      form.setValue("entries.0.amount", "");
    }
    setFxCurrencyOverride({
      beneficiary: fxBeneficiaryKey,
      currency:
        fxSupplierBalance.fxEurPayable.eligible && Number(fxSupplierBalance.fxEurPayable.balance) > 0 ? "EUR" : "USD",
    });
  }, [
    fxSupplierId,
    fxSupplierBalance?.fxEurPayable,
    fxBeneficiaryKey,
    fxCurrencyOverride,
    form,
    setFxCurrencyOverride,
  ]);
  const changeFxPayoutCurrency = (currency: "EUR" | "USD") => {
    if (currency === fxPayoutCurrency) return;
    setFxCurrencyOverride({ beneficiary: fxBeneficiaryKey, currency });
    // Never reuse a USD number as EUR (or vice versa).
    form.setValue("entries.0.amount", "");
  };

  // Most source pickers offer Cash/Bank only. Add active FX agent ledgers so
  // they are selectable directly in Pay From without editing their account.
  const paymentPayFromAccounts = useMemo(() => {
    const walletAccounts = (fxWallets?.wallets || []).map((w) => ({
      type: "ledger" as const,
      id: w.wallet.ledgerAccountId,
      name: w.wallet.accountName + " (FX EUR)",
      code: "FX",
    }));
    const present = new Set(payFromAccounts.map((account) => account.type + ":" + account.id));
    return [...payFromAccounts, ...walletAccounts.filter((a) => !present.has("ledger:" + a.id))].sort((a, b) =>
      a.name.localeCompare(b.name)
    );
  }, [payFromAccounts, fxWallets?.wallets]);

  const isWalletPayment = !!selectedFxWallet && activeTab === "payment" && !voucherIdToEdit;

  /** Validates and posts the wallet settlement; only called when isWalletPayment. */
  async function postWalletPayment(
    formData: VoucherFormData,
    {
      selectedCurrency,
      voucherEffectiveDate,
      modeApiRequest,
    }: { selectedCurrency: string; voucherEffectiveDate: string; modeApiRequest: ApiRequest }
  ) {
    // One atomic FX settlement creates a Payment voucher and a native EUR
    // wallet movement. Do not also submit to the generic USD voucher path.
    if (!selectedFxWallet) throw new Error("Choose an FX agent wallet");
    if (!navigator.onLine) throw new Error("FX payments must be posted online");
    if (!selectedFxWallet.synchronized) throw new Error("FX agent ledger needs reconciliation");
    if (fxSupplierBalanceLoading) throw new Error("Wait until the supplier's currency balance has loaded");
    if (fxPayoutCurrency === "USD" && selectedCurrency !== "USD") {
      throw new Error("Select USD as the display currency before entering a USD payout");
    }
    if (formData.optional) throw new Error("FX payments cannot be optional vouchers");
    if (fxPayoutCurrency === "USD" && (!/^\d+(?:\.\d{1,10})?$/.test(fxPaymentRate) || Number(fxPaymentRate) <= 0)) {
      throw new Error("Enter the negotiated USD per EUR payment rate");
    }
    if (formData.entries.length !== 1) {
      throw new Error("FX agent payment supports one beneficiary per voucher");
    }
    const [beneficiary] = formData.entries;
    if (!["ledger", "factorySupplier"].includes(beneficiary.accountType)) {
      throw new Error("Choose a factory supplier or ledger account as the beneficiary");
    }
    if (beneficiary.accountType === "ledger" && beneficiary.accountId === selectedFxWallet.wallet.ledgerAccountId) {
      throw new Error("FX agent cannot pay itself");
    }
    if (!/^\d+(?:\.\d{1,2})?$/.test(beneficiary.amount)) {
      throw new Error("Payment must be positive with at most 2 decimal places");
    }
    const amount = new Decimal(beneficiary.amount);
    if (amount.lte(0)) throw new Error("Payment must be positive");
    if (
      fxPayoutCurrency === "EUR" &&
      (beneficiary.accountType !== "factorySupplier" ||
        fxSupplierEurBalance === null ||
        (fxSupplierEurBasis !== "native-ledger" && amount.gt(fxSupplierEurBalance)))
    ) {
      throw new Error("Choose an eligible EUR supplier; broker payments must not exceed the settlement balance");
    }
    const eurNeeded = fxPayoutCurrency === "EUR" ? amount : amount.div(new Decimal(fxPaymentRate)).toDecimalPlaces(6);
    if (eurNeeded.lte(0) || eurNeeded.gt(new Decimal(selectedFxWallet.state.eur))) {
      throw new Error("FX agent has insufficient EUR for this payment");
    }
    if (fxPayoutCurrency === "USD" && !eurNeeded.times(new Decimal(fxPaymentRate)).toDecimalPlaces(2).eq(amount)) {
      throw new Error("USD amount cannot be paid precisely at this rate; adjust the amount or rate");
    }
    const date = format(formData.voucherDate, "yyyy-MM-dd");
    if (voucherEffectiveDate && voucherEffectiveDate !== date) {
      throw new Error("FX agent Payment Voucher requires the effective date to match the voucher date");
    }
    const fingerprint = JSON.stringify({
      walletId: selectedFxWallet.wallet.id,
      date,
      effectiveDate: voucherEffectiveDate || null,
      beneficiary: beneficiary.accountType + ":" + beneficiary.accountId,
      payoutCurrency: fxPayoutCurrency,
      amount: amount.toFixed(2),
      rate: fxPayoutCurrency === "USD" ? fxPaymentRate : null,
      notes: formData.notes,
      narration: beneficiary.narration,
      paymentAccountNarration: formData.paymentAccountNarration,
    });
    if (fxPaymentRequestRef.current?.fingerprint !== fingerprint) {
      fxPaymentRequestRef.current = { fingerprint, key: crypto.randomUUID() };
    }
    const result = await modeApiRequest(
      "POST",
      "/api/factory/fx-agent-wallets/" + selectedFxWallet.wallet.id + "/settle",
      {
        paymentVoucher: true,
        targetCurrency: fxPayoutCurrency,
        ...(fxPayoutCurrency === "EUR"
          ? { eurAmount: amount.toFixed(2) }
          : { usdAmount: amount.toFixed(2), rateUsdPerEur: fxPaymentRate }),
        targetKind: beneficiary.accountType,
        targetId: beneficiary.accountId,
        date,
        requestKey: fxPaymentRequestRef.current.key,
        narration: formData.notes || "",
        paymentAccountNarration: formData.paymentAccountNarration || "",
        beneficiaryNarration: beneficiary.narration || "",
      }
    );
    return result.json();
  }

  /** Asks the user to confirm the wallet payment; false when it must not be posted. */
  async function confirmWalletPayment(validEntries: VoucherFormData["entries"], toast: Toast): Promise<boolean> {
    if (!selectedFxWallet) return false;
    const rate = Number(fxPaymentRate);
    const amount = Number(validEntries[0]?.amount || 0);
    const directEur = fxPayoutCurrency === "EUR";
    const eurAmount = directEur ? amount : rate > 0 ? amount / rate : 0;
    if (
      fxSupplierBalanceLoading ||
      !Number.isFinite(eurAmount) ||
      eurAmount <= 0 ||
      validEntries.length !== 1 ||
      (!directEur && !fxPaymentRate) ||
      !["ledger", "factorySupplier"].includes(validEntries[0].accountType) ||
      (directEur &&
        (validEntries[0].accountType !== "factorySupplier" ||
          fxSupplierEurBalance === null ||
          (fxSupplierEurBasis !== "native-ledger" && eurAmount > fxSupplierEurBalance)))
    ) {
      toast({
        title: "Payment details required",
        description: directEur
          ? "Choose an eligible EUR supplier; broker payments must stay within the settlement balance."
          : "Choose one USD recipient, amount, and agreed EUR rate.",
        variant: "destructive",
      });
      return false;
    }
    const paymentDetails = directEur
      ? [
          { label: "Supplier receives (EUR)", value: amount.toFixed(2) },
          { label: "Agent EUR deducted", value: amount.toFixed(2) },
          ...(fxSupplierEurBasis === "native-ledger" &&
          fxSupplierEurBalance !== null &&
          amount > fxSupplierEurBalance
            ? [{ label: "Supplier advance (EUR)", value: new Decimal(amount).minus(fxSupplierEurBalance).toFixed(2) }]
            : []),
        ]
      : [
          { label: "USD recipient receives", value: amount.toFixed(2) },
          { label: "Agreed USD/EUR rate", value: fxPaymentRate },
          { label: "EUR deducted (approx.)", value: eurAmount.toFixed(6) },
        ];
    const confirmed = await confirmAction({
      title: "Post Payment Voucher?",
      description: directEur
        ? "No currency exchange or rate entry is needed."
        : "FX gain/loss is booked automatically.",
      details: [
        { label: "From", value: selectedFxWallet.wallet.accountName },
        { label: "To", value: validEntries[0].accountName },
        ...paymentDetails,
      ],
      confirmText: "Post Payment",
      tone: "warning",
    });
    if (!confirmed) return false;
    return true;
  }

  function resetWalletPayment() {
    fxPaymentRequestRef.current = null;
    setFxPaymentRate("");
    setFxCurrencyOverride(null);
  }

  return {
    fxWalletsLoading,
    selectedFxWallet,
    isWalletPayment,
    fxPaymentRate,
    setFxPaymentRate,
    fxPayoutCurrency,
    fxSupplierId,
    fxSupplierEurBalance,
    fxSupplierEurBasis,
    fxSupplierBalanceLoading,
    changeFxPayoutCurrency,
    paymentPayFromAccounts,
    postWalletPayment,
    confirmWalletPayment,
    resetWalletPayment,
  };
}
