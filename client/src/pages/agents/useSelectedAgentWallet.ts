import type { Company } from "../../contexts/useCompanySelectionState";
import { useQuery } from "@tanstack/react-query";
import { API } from "@/lib/api/endpoints";
import { apiRequest } from "@/lib/queryClient";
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
      const response = await apiRequest("GET", API.factory.fxAgentWallets.path);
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
