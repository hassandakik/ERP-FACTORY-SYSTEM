// Extracted from ./useVoucherFxWalletPayment.ts
import { useMemo } from "react";
import type { CombinedAccount } from "@/components/AccountAutocomplete";
import { useVoucherFxWallets } from "./useVoucherFxWallets";

export function useWalletPaymentAccounts(
  fxWallets: ReturnType<typeof useVoucherFxWallets>["fxWallets"],
  payFromAccounts: CombinedAccount[]
) {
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
  return paymentPayFromAccounts;
}
