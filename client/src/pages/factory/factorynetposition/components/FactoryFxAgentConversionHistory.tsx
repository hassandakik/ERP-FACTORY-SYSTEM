import { ErrorText } from "@/components/error-help/ErrorText";
// Extracted from ./FactoryFxAgentWalletCardView.tsx
import { formatFixed } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { confirmAction } from "@/components/ConfirmHost";
import type { useFactoryFxAgentWalletCardState } from "./useFactoryFxAgentWalletCardState";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryBooksCatalog } from "@/i18n/catalog/factory-books";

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
  const { t } = useModuleTranslation(factoryBooksCatalog);
  return (
    <section className="space-y-3 rounded-lg border p-3" data-testid="fx-conversion-history">
      <h4 className="text-sm font-semibold">{t("factory-books.usdEurConversionsAnd")}</h4>
      {reversalHistoryFailed && (
        <ErrorText role="alert" className="text-sm text-destructive-soft-foreground">
          {t("factory-books.conversionsCouldNotBe")}
        </ErrorText>
      )}
      {reversalHistory?.migrationRequired && (
        <p className="text-sm text-destructive">{t("factory-books.applyThe20261020Fx")}</p>
      )}
      {reversalHistory?.conversions.length === 0 && (
        <p className="text-xs text-muted-foreground">{t("factory-books.noConversionsRecorded")}</p>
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
                        title: t("factory-books.reverseThisConversion"),
                        description: t("factory-books.theUsdAmountWill"),
                        details: [
                          { label: t("factory-books.usdRestored"), value: formatFixed(item.usdAmount) },
                          { label: t("factory-books.eurDeducted"), value: formatFixed(item.eurAmount) },
                        ],
                        confirmText: t("factory-books.reverse"),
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
                  {t("factory-books.reverseToUsd")}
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
  const { t, tNode } = useModuleTranslation(factoryBooksCatalog);
  return (
    <div className="flex flex-wrap justify-between gap-2 text-sm">
      <div>
        <p className="font-medium">
          {tNode("factory-books.usdEur", {
            usdAmount: formatFixed(item.usdAmount),
            eurAmount: formatFixed(item.eurAmount),
          })}
        </p>
        <p className="text-xs text-muted-foreground">
          {tNode("factory-books.t1EurUsd", {
            date: item.date.slice(0, 10),
            rate: item.rate,
            value: item.actor ? " · " + item.actor : "",
          })}
        </p>
      </div>
      {item.reversed ? (
        <span className="text-xs text-muted-foreground">{t("factory-books.reversed")}</span>
      ) : item.hasLaterSettlement ? (
        <span className="text-xs text-destructive">{t("factory-books.eurUsedInA")}</span>
      ) : null}
    </div>
  );
}
