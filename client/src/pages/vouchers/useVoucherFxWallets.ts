// Extracted from ./useVoucherFxWalletPayment.ts
import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog } from "@/i18n/catalog/vouchers";

export function useVoucherFxWallets(
  selectedCompany: { id: number } | null | undefined,
  isFactoryMode: boolean,
  isFactoryCompany: boolean,
  isPOS: boolean
) {
  const { t } = useModuleTranslation(vouchersCatalog);
  const [fxPaymentRate, setFxPaymentRate] = useState("");
  const [fxCurrencyOverride, setFxCurrencyOverride] = useState<{
    beneficiary: string;
    currency: "EUR" | "USD";
  } | null>(null);
  const fxPaymentRequestRef = useRef<{ fingerprint: string; key: string } | null>(null);

  // Pay From can be an FX agent ledger. Wallet balances are native EUR,
  // while regular account balances are only historical USD book values.
  const { data: fxWallets, isLoading: fxWalletsLoading } = useQuery<{
    wallets: Array<{
      wallet: { id: number; ledgerAccountId: number; accountName: string };
      state: { eur: string; usd: string; totalBookUsd: string };
      synchronized: boolean;
    }>;
  }>({
    queryKey: ["/api/factory/fx-agent-wallets", selectedCompany?.id, "payment"],
    queryFn: async () => {
      const res = await fetch("/api/factory/fx-agent-wallets", { credentials: "include" });
      if (!res.ok) throw new Error(t("vouchers.unableToLoadFx"));
      return res.json();
    },
    enabled: isFactoryMode && isFactoryCompany && !isPOS,
    staleTime: 15_000,
  });
  return {
    fxPaymentRate,
    setFxPaymentRate,
    fxCurrencyOverride,
    setFxCurrencyOverride,
    fxPaymentRequestRef,
    fxWallets,
    fxWalletsLoading,
  };
}
