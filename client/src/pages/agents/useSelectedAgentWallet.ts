import type { Company } from "../../contexts/useCompanySelectionState";
import { useQuery } from "@tanstack/react-query";
import { API } from "@/lib/api/endpoints";
import type { Account } from "./agentStatementMath";

export function useSelectedAgentWallet(
  selectedCompany: Company | null,
  factoryMode: boolean,
  selectedAccount: Account | null
) {
  const { data: fxWalletData } = useQuery<{
    wallets: Array<{
      wallet: { ledgerAccountId: number };
      state: { usd: string; eur: string; eurBookUsd: string };
      currentUsd: string | null;
      synchronized: boolean;
    }>;
  }>({
    queryKey: [API.factory.fxAgentWallets.path, selectedCompany?.id, "agent-ledger"],
    queryFn: async () => {
      const response = await fetch(API.factory.fxAgentWallets.path, { credentials: "include" });
      if (!response.ok) throw new Error("Cannot load native FX agent balance");
      return response.json();
    },
    enabled: factoryMode && !!selectedAccount && !!selectedCompany,
    staleTime: 30_000,
  });
  const selectedFxWallet = fxWalletData?.wallets?.find(
    (item) => item.wallet.ledgerAccountId === Number(selectedAccount?.accountId)
  );
  return selectedFxWallet;
}
