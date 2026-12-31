import type { ReactNode } from "react";
import type { VoucherMoney } from "@/pages/vouchers/voucherMoney";
import { nothingPosted, type PostedEffect } from "@/pages/vouchers/postedVoucherEffect";
import { UseFormReturn, UseFieldArrayReturn, type SubmitHandler } from "react-hook-form";
import type { CombinedAccount } from "@/components/AccountAutocomplete";
import { Account } from "@/components/AccountSidebar";
import { type VoucherEntry } from "@/components/vouchers/VoucherEntriesTable";
import type { VoucherFormData } from "@/pages/vouchers/voucherTypes";
import { type FxWalletSummary } from "@/components/vouchers/FxWalletPayment";

export interface PaymentReceiptTabProps {
  splitSection?: ReactNode;
  splitDisabled?: boolean;
  splitEnabled?: boolean;
  form: UseFormReturn<VoucherFormData>;
  fieldArray: UseFieldArrayReturn<VoucherFormData, "entries", "id">;
  entries: VoucherEntry[];
  total: number;
  paymentAccountId: number;
  paymentAccountType: string;
  paymentAccountName: string;
  accountBalance: number;
  accountCurrencyBalances?: { currency: string; balance: number }[] | null;
  allAccounts: CombinedAccount[];
  payFromAccounts?: CombinedAccount[];
  sidebarAccounts: Account[];
  filteredSidebarAccounts: Account[];
  sidebarSearchValue: string;
  setSidebarSearchValue: (value: string) => void;
  sidebarHighlightedIndex: number;
  setSidebarHighlightedIndex: (index: number) => void;
  selectedAccountId: number | null;
  selectedAccountType: string | null;
  handleSidebarAccountSelect: (account: Account) => void;
  handleAmountCommit: (rowIndex: number) => void;
  handlePrint: () => void;
  handleExportVoucher?: (detailed: boolean) => void;
  onSubmit: SubmitHandler<VoucherFormData>;
  activeTab: "payment" | "receipt";
  activeRowIndex: number | null;
  setActiveRowIndex: (index: number | null) => void;
  onCreateAccount?: () => void;
  isFactoryCompany?: boolean;
  onAutoCreateAccount?: (name: string) => Promise<Account | null>;
  isAutoCreating?: boolean;
  isEditMode?: boolean;
  /** What the voucher being edited has already posted to each account. */
  postedEffect?: PostedEffect;
  isPending?: boolean;
  fxWallet?: FxWalletSummary;
  fxWalletsLoading?: boolean;
  fxPaymentRate?: string;
  onFxPaymentRateChange?: (value: string) => void;
  fxPayoutCurrency?: "EUR" | "USD";
  fxSupplierEurBalance?: number | null;
  fxSupplierEurBasis?: "broker-statement" | "native-ledger" | null;
  fxSupplierBalanceLoading?: boolean;
  onFxPayoutCurrencyChange?: (currency: "EUR" | "USD") => void;
  voucherNumber?: string;
  onAccountPickerOpen?: () => void;
  onAccountSearchChange?: (term: string) => void;
  effectiveDate?: string | null;
  /** The currency the voucher posts in: how its typed amounts read and compare with balances. */
  money: VoucherMoney;
  onEffectiveDateChange?: (v: string) => void;
}

type OptionalWithDefault =
  | "isFactoryCompany"
  | "isAutoCreating"
  | "isEditMode"
  | "postedEffect"
  | "isPending"
  | "fxWalletsLoading"
  | "fxPaymentRate"
  | "fxPayoutCurrency"
  | "fxSupplierEurBalance"
  | "fxSupplierEurBasis"
  | "fxSupplierBalanceLoading";

/** The form's props with every default filled in, handed whole to its parts. */
export type PaymentReceiptTabValues = PaymentReceiptTabProps &
  Required<Pick<PaymentReceiptTabProps, OptionalWithDefault>>;

export function paymentReceiptTabValues(props: PaymentReceiptTabProps): PaymentReceiptTabValues {
  const {
    isFactoryCompany = false,
    isAutoCreating = false,
    isEditMode = false,
    postedEffect = nothingPosted,
    isPending = false,
    fxWalletsLoading = false,
    fxPaymentRate = "",
    fxPayoutCurrency = "USD",
    fxSupplierEurBalance = null,
    fxSupplierEurBasis = null,
    fxSupplierBalanceLoading = false,
    ...rest
  } = props;
  return {
    ...rest,
    isFactoryCompany,
    isAutoCreating,
    isEditMode,
    postedEffect,
    isPending,
    fxWalletsLoading,
    fxPaymentRate,
    fxPayoutCurrency,
    fxSupplierEurBalance,
    fxSupplierEurBasis,
    fxSupplierBalanceLoading,
  };
}
