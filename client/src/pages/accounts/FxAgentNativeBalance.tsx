import { formatFixed } from "@/lib/format";
import { formatUsd } from "@/lib/moneyDisplay";
import type { FxAgentAccountBalance } from "./accountTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { accountsCatalog } from "@/i18n/catalog/accounts";

/**
 * Display-only denomination projection for a Factory FX ledger.
 * Source voucher entries stay in historical USD; native EUR comes from the
 * immutable wallet movements and is never inferred from the GL closing total.
 */
export function FxAgentNativeBalance({ wallet }: { wallet: FxAgentAccountBalance }) {
  const { tNode } = useModuleTranslation(accountsCatalog);
  if (!wallet.synchronized) {
    return (
      <div className="text-xs text-destructive" data-testid="fx-agent-ledger-drift">
        {tNode("accounts.fxWalletNeeds", { ledgerBookUsd: formatFixed(wallet.ledgerBookUsd) })}
      </div>
    );
  }

  // Only show spendable native balances. Historic USD remains in the statement/audit view.
  const hasUsdBalance = Math.round(Number(wallet.state.usd) * 100) !== 0;

  return (
    <div
      className="flex flex-wrap items-center justify-end gap-x-3 gap-y-0.5 font-mono tabular-nums"
      data-testid="fx-agent-native-compact"
    >
      <span className="text-sm font-semibold text-success-soft-foreground">EUR {formatFixed(wallet.state.eur)}</span>
      {hasUsdBalance && (
        <span className="text-sm font-semibold text-muted-foreground">USD {formatFixed(wallet.state.usd)}</span>
      )}
      {wallet.currentUsd !== null && (
        <span className="basis-full text-end text-xs text-muted-foreground" data-testid="fx-agent-current-usd">
          {tNode("accounts.settingsRate", { currentUsd: formatUsd(wallet.currentUsd) })}
        </span>
      )}
    </div>
  );
}
