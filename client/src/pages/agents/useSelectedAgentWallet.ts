import { apiRequest } from "@/lib/queryClient";
import type { Company } from "../../contexts/useCompanySelectionState";
import { useQuery } from "@tanstack/react-query";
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
    queryKey: ["/api/factory/fx-agent-wallets", selectedCompany?.id, "agent-ledger"],
    queryFn: async () => {
      const response = await apiRequest("GET", "/api/factory/fx-agent-wallets");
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
