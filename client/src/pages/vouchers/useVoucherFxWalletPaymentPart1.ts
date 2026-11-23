// Extracted from ./useVoucherFxWalletPayment.ts
import { useRef, useState } from "react";
import type { UseFormReturn } from "react-hook-form";
import { useQuery } from "@tanstack/react-query";
import type { CombinedAccount } from "@/components/AccountAutocomplete";
import type { VoucherFormData } from "@/pages/vouchers/voucherTypes";

export function useVoucherFxWalletPaymentPart1(
  selectedCompany: {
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
  }["selectedCompany"],
  isFactoryMode: {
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
  }["isFactoryMode"],
  isFactoryCompany: {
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
  }["isFactoryCompany"],
  isPOS: {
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
  }["isPOS"]
) {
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
      if (!res.ok) throw new Error("Unable to load FX agent wallet balances");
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
