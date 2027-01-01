import type { Account } from "./accountTypes";

/** The side an account's balance is on. */
export function accountSide({ balanceSide, balance }: Pick<Account, "balanceSide" | "balance">) {
  return balanceSide || (balance >= 0 ? "Dr" : "Cr");
}
