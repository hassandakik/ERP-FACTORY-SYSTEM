import type { Account } from "./accountTypes";

type GroupMember = Pick<Account, "balance" | "balanceSide" | "fxWallet">;

/**
 * Account display groups use the Settings-rate USD value for synchronized
 * Factory FX wallets, including any native USD held in the same wallet.
 * Missing valuations or unreconciled wallets retain their signed book value.
 * Never mutate the actual account balance or statement history.
 */
export function sumAccountGroupDisplayUsd(members: readonly GroupMember[]): number {
  return members.reduce((sum, account) => {
    const wallet = account.fxWallet;
    if (wallet?.synchronized && wallet.currentUsd !== null && wallet.currentUsd.trim() !== "") {
      const currentUsd = Number(wallet.currentUsd);
      if (Number.isFinite(currentUsd)) return sum + currentUsd;
    }
    const bookUsd =
      account.balanceSide === "Cr"
        ? -Math.abs(account.balance)
        : account.balanceSide === "Dr"
          ? Math.abs(account.balance)
          : account.balance;
    return sum + bookUsd;
  }, 0);
}
