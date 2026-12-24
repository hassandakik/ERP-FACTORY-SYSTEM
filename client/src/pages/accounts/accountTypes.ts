import type { Dispatch, SetStateAction } from "react";

export interface FxAgentAccountBalance {
  wallet?: { id: number; activatedOn: string; ledgerAccountId: number };
  state: {
    usd: string;
    eur: string;
    eurBookUsd: string;
    totalBookUsd: string;
  };
  ledgerBookUsd: string;
  bookDifferenceUsd: string;
  synchronized: boolean;
  currentUsd: string | null;
  currentRateUsdPerEur: string | null;
}

export interface Account {
  /** Factory Parties projection for linked customer ledgers; GL values remain separate. */
  partyBalance?: string;
  partyBalanceSide?: "Dr" | "Cr";
  /** Optional display-only FX projection. Never use for GL running-balance maths. */
  fxWallet?: FxAgentAccountBalance;
  id: string;
  accountId: number;
  type: string;
  code: string;
  name: string;
  classificationName?: string;
  balance: number;
  balanceSide: string | null;
  openingBalance?: number;
  openingBalanceSide?: string | null;
  active: boolean;
  isHidden?: boolean;
  subType?: string;
  parentId?: number;
  /** Synthetic group for directory rendering only; never a persisted ledger parent. */
  displayParentId?: number;
  accountType?: string;
}

export interface Transaction {
  entryId: number;
  voucherId: number;
  debitAmount: string;
  creditAmount: string;
  transactionCurrency?: string | null;
  transactionDebitAmount?: string | null;
  transactionCreditAmount?: string | null;
  baseDebitAmount?: string | null;
  baseCreditAmount?: string | null;
  historicalExchangeRate?: string | null;
  rateConvention?: string | null;
  companyId?: number;
  narration: string;
  voucherNumber: string;
  voucherType: string;
  voucherDate: string;
  effectiveDate?: string | null;
  voucherDescription: string;
  /** Original posting timestamp, used only to recognize Oct-14 legacy routine rows. */
  createdAt?: string | Date | null;
  destination?: string | null;
  currency?: string;
}

export interface WaRule {
  id?: number;
  enabled: boolean;
  whatsappChatId: string;
  sendOnPayment: boolean;
  sendOnReceipt: boolean;
  sendOnJournal: boolean;
}

export interface WaChat {
  id: string;
  name: string;
  contactName?: string;
  type: string;
}

interface PendingMutationState {
  isPending?: boolean;
}

interface SaveWaRuleMutation extends PendingMutationState {
  mutate: (rule: WaRule) => void;
}

export interface AccountDialogsProps {
  waRuleDialogOpen: boolean;
  setWaRuleDialogOpen: Dispatch<SetStateAction<boolean>>;
  waChatSearch: string;
  setWaChatSearch: Dispatch<SetStateAction<string>>;
  waRuleDraft: WaRule;
  setWaRuleDraft: Dispatch<SetStateAction<WaRule>>;
  filteredWaChats: WaChat[];
  saveWaRuleMutation: SaveWaRuleMutation;
  waChatsLoading: boolean;
  waChatsError: boolean;
  refetchWaChats: () => void;
}
