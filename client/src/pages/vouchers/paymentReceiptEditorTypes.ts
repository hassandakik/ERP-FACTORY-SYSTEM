// The Payment/Receipt voucher editor's contract, grouped by concern so the page and the
// panel read only the group they need.
import type { Dispatch, ReactNode, RefObject, SetStateAction } from "react";
import type { Account } from "@/components/AccountSidebar";
import type { CombinedAccount } from "@/components/AccountAutocomplete";
import type { PaymentReceiptTabProps } from "@/components/vouchers/PaymentReceiptTab";
import type { Currency } from "@/contexts/CurrencyContextValueProvider";
import type { WhatsAppPromptState } from "@/lib/whatsapp-prompt";
import type { VoucherFormData } from "./voucherTypes";
import type { VoucherMoney } from "./voucherMoney";
import type { PaymentReceiptForm } from "./usePaymentReceiptForm";

type TabProps = PaymentReceiptTabProps;
export type CreateAccountTab = "payment" | "receipt" | "journal";

export interface PaymentReceiptEditor {
  form: PaymentReceiptForm["form"];
  fieldArray: PaymentReceiptForm["fieldArray"];
  entries: PaymentReceiptForm["entries"];
  total: number;
  /** How the typed amounts and their total read, and what they come to in USD. */
  money: VoucherMoney;
  postedEffect: PaymentReceiptForm["postedEffect"];
  /** The voucher id the credit-note tab edits (follows the deep link). */
  editVoucherId: number | null;
  voucherNumber: string | undefined;
  accounts: {
    all: CombinedAccount[];
    payFrom: CombinedAccount[];
    /** Pay-from choices for a payment (adds the FX wallets where allowed). */
    paymentPayFrom: TabProps["payFromAccounts"];
    sidebar: Account[];
    filteredSidebar: Account[];
    loadFailed: boolean;
    retryLoad: () => void;
    requestPickers: () => void;
    setLiveSearch: (term: string) => void;
  };
  paymentAccount: {
    id: number;
    type: string;
    name: string;
    balance: number;
    currencyBalances: TabProps["accountCurrencyBalances"];
  };
  picker: {
    searchValue: string;
    setSearchValue: (value: string) => void;
    highlightedIndex: number;
    setHighlightedIndex: (index: number) => void;
    selectedAccountId: number | null;
    selectedAccountType: string | null;
    activeRowIndex: number | null;
    setActiveRowIndex: (index: number | null) => void;
    selectAccount: (account: Account) => void;
    commitAmount: (rowIndex: number) => void;
    autoCreateAccount: (name: string) => Promise<Account | null>;
    isAutoCreating: boolean;
  };
  rate: {
    selectedCurrency: Currency;
    transactionRate: number | null;
    setTransactionRate: (rate: number | null) => void;
    postingCurrency: Currency;
    postingRate: number | null;
    effectiveDate: string;
    setEffectiveDate: (date: string) => void;
  };
  draft: { age: string | null; restore: () => void; discard: () => void };
  fx: Pick<
    TabProps,
    | "fxWallet"
    | "fxWalletsLoading"
    | "fxPaymentRate"
    | "onFxPaymentRateChange"
    | "fxPayoutCurrency"
    | "fxSupplierEurBalance"
    | "fxSupplierEurBasis"
    | "fxSupplierBalanceLoading"
    | "onFxPayoutCurrencyChange"
  >;
  intercompanyDetails: ReactNode;
  submit: { onSubmit: (data: VoucherFormData) => Promise<void>; isPending: boolean };
  output: {
    printRef: RefObject<HTMLDivElement | null>;
    print: () => void;
    /** Amounts as the printed voucher shows them. */
    formatAmount: VoucherMoney["format"];
    exportVoucher: (detailed: boolean) => void;
  };
  createAccount: {
    isOpen: boolean;
    open: (tab: CreateAccountTab, rowIndex?: number) => void;
    close: () => void;
    onCreated: (account: { id: number; name: string; type: string }) => void;
  };
  whatsappPrompt: { prompt: WhatsAppPromptState; setPrompt: Dispatch<SetStateAction<WhatsAppPromptState>> };
}

/** The account picker's state, before the handlers that change it are attached. */
export interface PaymentReceiptPickerState {
  searchValue: string;
  setSearchValue: Dispatch<SetStateAction<string>>;
  highlightedIndex: number;
  setHighlightedIndex: Dispatch<SetStateAction<number>>;
  selectedAccountId: number | null;
  setSelectedAccountId: Dispatch<SetStateAction<number | null>>;
  selectedAccountType: string | null;
  setSelectedAccountType: Dispatch<SetStateAction<string | null>>;
  activeRowIndex: number | null;
  setActiveRowIndex: Dispatch<SetStateAction<number | null>>;
  isAutoCreating: boolean;
  setIsAutoCreating: Dispatch<SetStateAction<boolean>>;
}
