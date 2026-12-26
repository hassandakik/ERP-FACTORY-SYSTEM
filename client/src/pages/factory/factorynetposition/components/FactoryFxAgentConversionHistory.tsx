// Extracted from ./FactoryFxAgentWalletCardView.tsx
import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
import { formatFixed } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { confirmAction } from "@/components/ConfirmHost";
import type { useFactoryFxAgentWalletCardState } from "./useFactoryFxAgentWalletCardState";
import { voidAsync } from "@/lib/voidAsync";

export function FactoryFxAgentConversionHistory({
  reversalHistory,
  reversalHistoryFailed,
  canEdit,
  active,
  write,
}: {
  reversalHistory: ReturnType<typeof useFactoryFxAgentWalletCardState>["reversalHistory"];
  reversalHistoryFailed: boolean;
  canEdit: boolean;
  active: ReturnType<typeof useFactoryFxAgentWalletCardState>["active"];
  write: ReturnType<typeof useFactoryFxAgentWalletCardState>["write"];
}) {
  return (
    <section className="space-y-3 rounded-lg border p-3" data-testid="fx-conversion-history">
      <h4 className="text-sm font-semibold">USD → EUR conversions and reversals</h4>
      {reversalHistoryFailed && (
        <p role="alert" className="text-sm text-destructive-soft-foreground">
          Conversions could not be loaded.
          <ErrorHelpButton />
        </p>
      )}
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
            <ConversionSummary item={item} />
            {reversible && (
              <div className="flex flex-col gap-2 sm:flex-row">
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  disabled={write.isPending}
                  onClick={voidAsync(async () => {
                    if (
                      await confirmAction({
                        title: "Reverse this conversion?",
                        description:
                          "The USD amount will be restored by deducting exactly the EUR amount. Original entries will remain in the audit trail.",
                        details: [
                          { label: "USD restored", value: formatFixed(item.usdAmount) },
                          { label: "EUR deducted", value: formatFixed(item.eurAmount) },
                        ],
                        confirmText: "Reverse",
                        tone: "destructive",
                      })
                    ) {
                      write.mutate({
                        path: "/api/factory/fx-agent-wallets/" + active.wallet.id + "/reverse-conversion",
                        posts: true,
                        body: {
                          conversionId: item.id,
                          reason: "Factory FX conversion reversal confirmed by the operator",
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

function ConversionSummary({
  item,
}: {
  item: NonNullable<ReturnType<typeof useFactoryFxAgentWalletCardState>["reversalHistory"]>["conversions"][number];
}) {
  return (
    <div className="flex flex-wrap justify-between gap-2 text-sm">
      <div>
        <p className="font-medium">
          USD {formatFixed(item.usdAmount)} → EUR {formatFixed(item.eurAmount)}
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
  );
}
