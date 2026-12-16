// Extracted from ./FactoryFxAgentWalletCardView.tsx
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { confirmAction } from "@/components/ConfirmHost";
import { fmt } from "./useFactoryFxAgentWalletCardState";
import type { useFactoryFxAgentWalletCardState } from "./useFactoryFxAgentWalletCardState";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import { voidAsync } from "@/lib/voidAsync";

export function FactoryFxAgentConversionHistory({
  reversalHistory,
  canEdit,
  active,
  reversalReason,
  setReversalReason,
  write,
}: {
  reversalHistory: ReturnType<typeof useFactoryFxAgentWalletCardState>["reversalHistory"];
  canEdit: boolean;
  active: ReturnType<typeof useFactoryFxAgentWalletCardState>["active"];
  reversalReason: string;
  setReversalReason: Dispatch<SetStateAction<string>>;
  write: ReturnType<typeof useFactoryFxAgentWalletCardState>["write"];
}) {
  return (
    <section className="space-y-3 rounded-lg border p-3" data-testid="fx-conversion-history">
      <h4 className="text-sm font-semibold">USD → EUR conversions and reversals</h4>
      {reversalHistory?.migrationRequired && (
        <p className="text-sm text-destructive">
          Apply the 20261020 FX reversal SQL migration before reversing conversions.
        </p>
      )}
      {reversalHistory?.conversions.length === 0 && (
        <p className="text-xs text-muted-foreground">No conversions recorded.</p>
      )}
      {reversalHistory?.conversions.map((item) => {
        const reversible =
          canEdit &&
          active.synchronized &&
          !item.reversed &&
          !item.hasLaterSettlement &&
          !reversalHistory.migrationRequired;
        return (
          <div key={item.id} className="space-y-2 rounded-md border p-3">
            <div className="flex flex-wrap justify-between gap-2 text-sm">
              <div>
                <p className="font-medium">
                  USD {fmt(item.usdAmount)} → EUR {fmt(item.eurAmount)}
                </p>
                <p className="text-xs text-muted-foreground">
                  {item.date.slice(0, 10)} · 1 EUR = USD {item.rate}
                  {item.actor ? " · " + item.actor : ""}
                </p>
              </div>
              {item.reversed ? (
                <span className="text-xs text-muted-foreground">Reversed</span>
              ) : item.hasLaterSettlement ? (
                <span className="text-xs text-destructive">EUR used in a later payment — reversal blocked</span>
              ) : null}
            </div>
            {reversible && (
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input
                  placeholder="Reason for reversal (required)"
                  aria-label={"Reason for reversal " + item.id}
                  maxLength={500}
                  value={reversalReason}
                  onChange={(e) => setReversalReason(e.target.value)}
                />
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  disabled={write.isPending || !reversalReason.trim()}
                  onClick={voidAsync(async () => {
                    if (
                      await confirmAction({
                        title: "Reverse this conversion?",
                        description:
                          "The USD amount will be restored by deducting exactly the EUR amount. Original entries will remain in the audit trail.",
                        details: [
                          { label: "USD restored", value: fmt(item.usdAmount) },
                          { label: "EUR deducted", value: fmt(item.eurAmount) },
                        ],
                        confirmText: "Reverse",
                        tone: "destructive",
                      })
                    ) {
                      write.mutate({
                        path: "/api/factory/fx-agent-wallets/" + active.wallet.id + "/reverse-conversion",
                        body: {
                          conversionId: item.id,
                          reason: reversalReason.trim(),
                          requestKey: crypto.randomUUID(),
                        },
                      });
                    }
                  })}
                >
                  Reverse to USD
                </Button>
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
}
