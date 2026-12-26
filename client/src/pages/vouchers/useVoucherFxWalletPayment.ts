import {
  validateEffectiveDate,
  validateUsdAmount,
  validateUsdCurrency,
  isBalancePending,
  resolveEuroMode,
} from "./fxWalletValidation";
/**
 * FX agent wallet payments for the Payment voucher (b0de355, #2404, #2405):
 * a Pay From ledger can be an FX agent whose balance is native EUR. Paying
 * from it posts one atomic settlement (Payment voucher + EUR wallet movement)
 * instead of the generic USD voucher. Extracted from pages/Vouchers.tsx.
 */
import { useEffect } from "react";
import type { UseFormReturn } from "react-hook-form";
import Decimal from "decimal.js";
import { confirmAction } from "@/components/ConfirmHost";
import { format } from "date-fns";
import type { CombinedAccount } from "@/components/AccountAutocomplete";
import type { VoucherFormData } from "@/pages/vouchers/voucherTypes";
import { useVoucherFxWallets } from "./useVoucherFxWallets";
import { useVoucherFxWalletSelection } from "./useVoucherFxWalletSelection";
import { useWalletPaymentAccounts } from "./useWalletPaymentAccounts";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog, vouchersText } from "@/i18n/catalog/vouchers";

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
  const { t } = useModuleTranslation(vouchersCatalog);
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
  const paymentPayFromAccounts = useWalletPaymentAccounts(fxWallets, payFromAccounts);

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
    if (!selectedFxWallet) throw new Error(t("vouchers.chooseAnFxAgent"));
    if (!navigator.onLine) throw new Error(t("vouchers.fxPaymentsMustBe"));
    if (!selectedFxWallet.synchronized) throw new Error(t("vouchers.fxAgentLedgerNeeds"));
    if (fxSupplierBalanceLoading) throw new Error(t("vouchers.waitUntilTheSupplier"));
    validateUsdCurrency(fxPayoutCurrency, selectedCurrency);
    if (formData.optional) throw new Error(t("vouchers.fxPaymentsCannotBe"));
    validateUsdAmount(fxPayoutCurrency, fxPaymentRate);
    if (formData.entries.length !== 1) {
      throw new Error(t("vouchers.fxAgentPaymentSupports"));
    }
    const [beneficiary] = formData.entries;
    if (!["ledger", "factorySupplier"].includes(beneficiary.accountType)) {
      throw new Error(t("vouchers.chooseAFactorySupplier"));
    }
    const checkBeneficiary = () =>
      checkedBeneficiaryAmount({
        beneficiary,
        selectedFxWallet,
        fxPayoutCurrency,
        fxSupplierEurBalance,
        fxSupplierEurBasis,
      });

    const amount = checkBeneficiary();
    const eurNeeded = fxPayoutCurrency === "EUR" ? amount : amount.div(new Decimal(fxPaymentRate)).toDecimalPlaces(6);
    if (eurNeeded.lte(0) || eurNeeded.gt(new Decimal(selectedFxWallet.state.eur))) {
      throw new Error(t("vouchers.fxAgentHasInsufficient"));
    }
    if (fxPayoutCurrency === "USD" && !eurNeeded.times(new Decimal(fxPaymentRate)).toDecimalPlaces(2).eq(amount)) {
      throw new Error(t("vouchers.usdAmountCannotBe"));
    }
    const date = format(formData.voucherDate, "yyyy-MM-dd");
    validateEffectiveDate(voucherEffectiveDate, date);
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
    const buildModeApiRequestInput = (
      activeFxPaymentRequestRefCurrent: NonNullable<typeof fxPaymentRequestRef.current>
    ) => ({
      paymentVoucher: true,
      targetCurrency: fxPayoutCurrency,
      ...(fxPayoutCurrency === "EUR"
        ? { eurAmount: amount.toFixed(2) }
        : { usdAmount: amount.toFixed(2), rateUsdPerEur: fxPaymentRate }),
      targetKind: beneficiary.accountType,
      targetId: beneficiary.accountId,
      date,
      requestKey: activeFxPaymentRequestRefCurrent.key,
      narration: formData.notes || "",
      paymentAccountNarration: formData.paymentAccountNarration || "",
      beneficiaryNarration: beneficiary.narration || "",
    });
    const result = await modeApiRequest(
      "POST",
      "/api/factory/fx-agent-wallets/" + selectedFxWallet.wallet.id + "/settle",
      buildModeApiRequestInput(fxPaymentRequestRef.current)
    );
    return result.json();
  }
  /** Asks the user to confirm the wallet payment; false when it must not be posted. */
  async function confirmWalletPayment(validEntries: VoucherFormData["entries"], toast: Toast): Promise<boolean> {
    if (!selectedFxWallet) return false;
    const rate = Number(fxPaymentRate);
    const amount = Number(validEntries[0]?.amount || 0);
    const { directEur, eurAmount } = resolveEuroMode(fxPayoutCurrency, amount, rate);
    const matchesBalancePendingFxSupplier = () =>
      isBalancePending(fxSupplierBalanceLoading, eurAmount) ||
      validEntries.length !== 1 ||
      (!directEur && !fxPaymentRate) ||
      !["ledger", "factorySupplier"].includes(validEntries[0].accountType) ||
      (directEur &&
        (validEntries[0].accountType !== "factorySupplier" ||
          fxSupplierEurBalance === null ||
          (fxSupplierEurBasis !== "native-ledger" && eurAmount > fxSupplierEurBalance)));
    if (matchesBalancePendingFxSupplier()) {
      toast({
        title: t("vouchers.paymentDetailsRequired"),
        description: directEur ? t("vouchers.chooseAnEligibleEur2") : t("vouchers.chooseOneUsdRecipient"),
        variant: "destructive",
      });
      return false;
    }
    const paymentDetails = directEur
      ? [
          { label: t("vouchers.supplierReceivesEur"), value: amount.toFixed(2) },
          { label: t("vouchers.agentEurDeducted"), value: amount.toFixed(2) },
          ...(fxSupplierEurBasis === "native-ledger" && fxSupplierEurBalance !== null && amount > fxSupplierEurBalance
            ? [
                {
                  label: t("vouchers.supplierAdvanceEur"),
                  value: new Decimal(amount).minus(fxSupplierEurBalance).toFixed(2),
                },
              ]
            : []),
        ]
      : [
          { label: t("vouchers.usdRecipientReceives"), value: amount.toFixed(2) },
          { label: t("vouchers.agreedUsdEurRate2"), value: fxPaymentRate },
          { label: t("vouchers.eurDeductedApprox"), value: eurAmount.toFixed(6) },
        ];
    const confirmed = await confirmAction({
      title: t("vouchers.postPaymentVoucher"),
      description: directEur ? t("vouchers.noCurrencyExchangeOr") : t("vouchers.fxGainLossIs"),
      details: [
        { label: t("vouchers.from3"), value: selectedFxWallet.wallet.accountName },
        { label: t("vouchers.to2"), value: validEntries[0].accountName },
        ...paymentDetails,
      ],
      confirmText: t("vouchers.postPayment"),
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

function checkedBeneficiaryAmount({
  beneficiary,
  selectedFxWallet,
  fxPayoutCurrency,
  fxSupplierEurBalance,
  fxSupplierEurBasis,
}: {
  beneficiary: {
    accountType: "ledger" | "bank" | "supplier" | "employee" | "fixedAsset" | "customer" | "factorySupplier";
    accountId: number;
    accountName: string;
    amount: string;
    narration?: string | undefined;
  };
  selectedFxWallet: {
    wallet: { id: number; ledgerAccountId: number; accountName: string };
    state: { eur: string; usd: string; totalBookUsd: string };
    synchronized: boolean;
  };
  fxPayoutCurrency: string;
  fxSupplierEurBalance: number | null;
  fxSupplierEurBasis: string | null;
}) {
  if (beneficiary.accountType === "ledger" && beneficiary.accountId === selectedFxWallet.wallet.ledgerAccountId) {
    throw new Error(vouchersText("vouchers.fxAgentCannotPay"));
  }
  if (!/^\d+(?:\.\d{1,2})?$/.test(beneficiary.amount)) {
    throw new Error(vouchersText("vouchers.paymentMustBePositive"));
  }
  const amount = new Decimal(beneficiary.amount);
  if (amount.lte(0)) throw new Error(vouchersText("vouchers.paymentMustBePositive2"));
  if (
    fxPayoutCurrency === "EUR" &&
    (beneficiary.accountType !== "factorySupplier" ||
      fxSupplierEurBalance === null ||
      (fxSupplierEurBasis !== "native-ledger" && amount.gt(fxSupplierEurBalance)))
  ) {
    throw new Error(vouchersText("vouchers.chooseAnEligibleEur"));
  }
  return amount;
}
