import { moneyString } from "./lib/money";
import Decimal from "decimal.js";
import {
  Phase1AccountingValidationError,
  positive,
  nonNegative,
  calculateSaleEconomics,
  type MoneyInput,
} from "./partnerAccountingHelpers";
export {
  Phase1AccountingValidationError,
  buildContainerReservePlan,
  buildFundingAllocationPlan,
  calculateSaleEconomics,
  type MoneyInput,
  type ContainerReservePlan,
  type FundingAllocationPlan,
  type SaleEconomics,
} from "./partnerAccountingHelpers";

export type PostingAccount =
  { kind: "ledger"; id: number; name?: string } | { kind: "bank"; id: number; name?: string };

export type Phase1VoucherType = "Receipt" | "Payment" | "Journal" | "Contra" | "Sales";

export interface Phase1VoucherEntry {
  ledgerAccountId?: number;
  bankAccountId?: number;
  debitAmount: string;
  creditAmount: string;
  narration: string;
}

export interface Phase1VoucherDraft {
  voucherType: Phase1VoucherType;
  totalAmount: string;
  locationId?: number;
  description: string;
  entries: Phase1VoucherEntry[];
}

function validateAccount(account: PostingAccount, fieldName: string): void {
  if (!Number.isInteger(account.id) || account.id <= 0) {
    throw new Phase1AccountingValidationError(`${fieldName} must reference a positive account id`);
  }
}

function accountFields(account: PostingAccount): Pick<Phase1VoucherEntry, "ledgerAccountId" | "bankAccountId"> {
  validateAccount(account, "account");
  return account.kind === "bank" ? { bankAccountId: account.id } : { ledgerAccountId: account.id };
}

function debit(account: PostingAccount, amount: Decimal, narration: string): Phase1VoucherEntry {
  return {
    ...accountFields(account),
    debitAmount: moneyString(amount),
    creditAmount: "0.00",
    narration,
  };
}

function credit(account: PostingAccount, amount: Decimal, narration: string): Phase1VoucherEntry {
  return {
    ...accountFields(account),
    debitAmount: "0.00",
    creditAmount: moneyString(amount),
    narration,
  };
}

export function assertBalancedPhase1Voucher(voucher: Phase1VoucherDraft): Phase1VoucherDraft {
  if (voucher.entries.length < 2) {
    throw new Phase1AccountingValidationError("A Phase 1 voucher must contain at least two entries");
  }
  if (voucher.locationId !== undefined && (!Number.isInteger(voucher.locationId) || voucher.locationId <= 0)) {
    throw new Phase1AccountingValidationError("locationId must be a positive integer when supplied");
  }

  let debits = new Decimal(0);
  let credits = new Decimal(0);

  for (const [index, entry] of voucher.entries.entries()) {
    const debitAmount = nonNegative(entry.debitAmount, `entries[${index}].debitAmount`);
    const creditAmount = nonNegative(entry.creditAmount, `entries[${index}].creditAmount`);
    const accountCount = Number(entry.ledgerAccountId !== undefined) + Number(entry.bankAccountId !== undefined);

    if (accountCount !== 1) {
      throw new Phase1AccountingValidationError(`entries[${index}] must reference exactly one ledger or bank account`);
    }
    if (debitAmount.gt(0) === creditAmount.gt(0)) {
      throw new Phase1AccountingValidationError(
        `entries[${index}] must contain either a debit or a credit, but not both`
      );
    }

    debits = debits.plus(debitAmount);
    credits = credits.plus(creditAmount);
  }

  if (!debits.eq(credits)) {
    throw new Phase1AccountingValidationError(
      `Voucher is not balanced: debits ${moneyString(debits)} do not equal credits ${moneyString(credits)}`
    );
  }

  return voucher;
}

function finalizeVoucher(voucher: Phase1VoucherDraft): Phase1VoucherDraft {
  return assertBalancedPhase1Voucher(voucher);
}

export function buildPartnerCashContributionVoucher(input: {
  amountUsd: MoneyInput;
  cashAccount: PostingAccount;
  partnerCapitalAccount: PostingAccount;
  partnerName: string;
}): Phase1VoucherDraft {
  const amount = positive(input.amountUsd, "amountUsd");
  const description = `${input.partnerName} cash contribution`;

  return finalizeVoucher({
    voucherType: "Receipt",
    totalAmount: moneyString(amount),
    description,
    entries: [debit(input.cashAccount, amount, description), credit(input.partnerCapitalAccount, amount, description)],
  });
}

export function buildInventoryInTransitContributionVoucher(input: {
  goodsCostUsd: MoneyInput;
  stockOtwAccount: PostingAccount;
  partnerCapitalAccount: PostingAccount;
  partnerName: string;
  containerReference?: string;
}): Phase1VoucherDraft {
  const amount = positive(input.goodsCostUsd, "goodsCostUsd");
  const reference = input.containerReference ? ` (${input.containerReference})` : "";
  const description = `${input.partnerName} inventory contribution - Stock OTW${reference}`;

  return finalizeVoucher({
    voucherType: "Journal",
    totalAmount: moneyString(amount),
    description,
    entries: [
      debit(input.stockOtwAccount, amount, description),
      credit(input.partnerCapitalAccount, amount, description),
    ],
  });
}

export function buildContainerCostPaymentVoucher(input: {
  amountUsd: MoneyInput;
  stockOtwAccount: PostingAccount;
  paymentAccount: PostingAccount;
  chargeLabel: string;
  containerReference?: string;
}): Phase1VoucherDraft {
  const amount = positive(input.amountUsd, "amountUsd");
  const reference = input.containerReference ? ` (${input.containerReference})` : "";
  const description = `${input.chargeLabel} capitalized to Stock OTW${reference}`;

  return finalizeVoucher({
    voucherType: "Payment",
    totalAmount: moneyString(amount),
    description,
    entries: [debit(input.stockOtwAccount, amount, description), credit(input.paymentAccount, amount, description)],
  });
}

export function buildContainerOffloadVoucher(input: {
  totalLandedCostUsd: MoneyInput;
  inventoryAccount: PostingAccount;
  stockOtwAccount: PostingAccount;
  locationId: number;
  containerReference?: string;
}): Phase1VoucherDraft {
  const amount = positive(input.totalLandedCostUsd, "totalLandedCostUsd");
  const reference = input.containerReference ? ` (${input.containerReference})` : "";
  const description = `Container offload from Stock OTW to inventory${reference}`;

  return finalizeVoucher({
    voucherType: "Journal",
    totalAmount: moneyString(amount),
    locationId: input.locationId,
    description,
    entries: [debit(input.inventoryAccount, amount, description), credit(input.stockOtwAccount, amount, description)],
  });
}

export function buildSavingsTransferVoucher(input: {
  amountUsd: MoneyInput;
  operatingCashAccount: PostingAccount;
  savingsAccount: PostingAccount;
}): Phase1VoucherDraft {
  const amount = positive(input.amountUsd, "amountUsd");
  const description = "Transfer available cash to owner-controlled savings";

  return finalizeVoucher({
    voucherType: "Contra",
    totalAmount: moneyString(amount),
    description,
    entries: [
      debit(input.savingsAccount, amount, description),
      credit(input.operatingCashAccount, amount, description),
    ],
  });
}

export function buildOwnerWithdrawalVoucher(input: {
  amountUsd: MoneyInput;
  ownerDrawingsAccount: PostingAccount;
  paymentAccount: PostingAccount;
  ownerName: string;
}): Phase1VoucherDraft {
  const amount = positive(input.amountUsd, "amountUsd");
  const description = `${input.ownerName} owner withdrawal`;

  return finalizeVoucher({
    voucherType: "Payment",
    totalAmount: moneyString(amount),
    description,
    entries: [
      debit(input.ownerDrawingsAccount, amount, description),
      credit(input.paymentAccount, amount, description),
    ],
  });
}

export function buildLocationSaleVoucher(input: {
  quantity: MoneyInput;
  salePricePerUnitUsd: MoneyInput;
  inventoryCostPerUnitUsd: MoneyInput;
  locationId: number;
  cashOrReceivableAccount: PostingAccount;
  salesRevenueAccount: PostingAccount;
  cogsAccount: PostingAccount;
  inventoryAccount: PostingAccount;
  description?: string;
}): Phase1VoucherDraft {
  const economics = calculateSaleEconomics(input);
  const revenue = positive(economics.revenueUsd, "revenueUsd");
  const cogs = nonNegative(economics.cogsUsd, "cogsUsd");
  const description = input.description ?? `Location ${input.locationId} sale`;

  const entries: Phase1VoucherEntry[] = [
    debit(input.cashOrReceivableAccount, revenue, `${description} - proceeds`),
    credit(input.salesRevenueAccount, revenue, `${description} - revenue`),
  ];

  if (cogs.gt(0)) {
    entries.push(
      debit(input.cogsAccount, cogs, `${description} - cost of goods sold`),
      credit(input.inventoryAccount, cogs, `${description} - inventory relief`)
    );
  }

  return finalizeVoucher({
    voucherType: "Sales",
    totalAmount: economics.revenueUsd,
    locationId: input.locationId,
    description,
    entries,
  });
}
