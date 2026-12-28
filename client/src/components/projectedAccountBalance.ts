import type { PostedEffect } from "@/pages/vouchers/postedVoucherEffect";
import type { Account, VoucherEntry } from "./useAccountSidebarState";

interface VoucherProjection {
  entries: VoucherEntry[];
  mode: "payment" | "receipt";
  paymentAccountId: number;
  paymentAccountType: string;
  voucherTotal: number;
  /** What the voucher being edited has already posted to each account; its balances include it. */
  postedEffect: PostedEffect;
}

/** An account's balance (debit positive) once the payment or receipt is saved. */
export function projectedAccountBalance(account: Account, voucher: VoucherProjection): number {
  const balance = Number(account.balance ?? 0) - voucher.postedEffect(account.type, account.id);
  const change = accountChange(account, voucher);
  return Math.round((balance + change) * 100) / 100;
}

function accountChange(account: Account, voucher: VoucherProjection): number {
  const isPayment = voucher.mode === "payment";
  if (account.id === voucher.paymentAccountId && account.type === voucher.paymentAccountType) {
    // A payment credits the account it is paid from; a receipt debits the one it goes into.
    if (!(voucher.voucherTotal > 0)) return 0;
    return isPayment ? -voucher.voucherTotal : voucher.voucherTotal;
  }
  // The lines take the other side: debits on a payment, credits on a receipt.
  const amount = voucher.entries
    .filter((entry) => entry.accountId === account.id && entry.accountType === account.type)
    .reduce((sum, entry) => sum + (Number(entry.amount) || 0), 0);
  if (!(amount > 0)) return 0;
  return isPayment ? amount : -amount;
}
