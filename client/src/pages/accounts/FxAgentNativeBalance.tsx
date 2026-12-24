import type { FxAgentAccountBalance } from "./accountTypes";
import { formatNumber } from "@/lib/formatNumber";

/**
 * Display-only denomination projection for a Factory FX ledger.
 * Source voucher entries stay in historical USD; native EUR comes from the
 * immutable wallet movements and is never inferred from the GL closing total.
 */
export function FxAgentNativeBalance({ wallet }: { wallet: FxAgentAccountBalance }) {
  if (!wallet.synchronized) {
    return (
      <div className="text-xs text-destructive" data-testid="fx-agent-ledger-drift">
        FX wallet needs reconciliation — USD ledger {formatNumber(Number(wallet.ledgerBookUsd), 2, 2)}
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
      <span className="text-sm font-semibold text-success-soft-foreground">
        EUR {formatNumber(Number(wallet.state.eur), 2, 2)}
      </span>
      {hasUsdBalance && (
        <span className="text-sm font-semibold text-muted-foreground">
          USD {formatNumber(Number(wallet.state.usd), 2, 2)}
        </span>
      )}
      {wallet.currentUsd !== null && (
        <span className="basis-full text-end text-xs text-muted-foreground" data-testid="fx-agent-current-usd">
          $ {formatNumber(Number(wallet.currentUsd), 2, 2)} at Settings rate
        </span>
      )}
    </div>
  );
}
