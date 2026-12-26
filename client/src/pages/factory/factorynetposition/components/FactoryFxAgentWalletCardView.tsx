import { formatFixed } from "@/lib/format";
import type { Dispatch, SetStateAction } from "react";
import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
// Extracted from ./FactoryFxAgentWalletCard.tsx to keep that module under the source-size cap.
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { confirmAction } from "@/components/ConfirmHost";
import { FactoryFxAgentWalletCardSection, useFactoryFxAgentWalletCardState } from "./useFactoryFxAgentWalletCardState";
import { FactoryFxAgentWalletForms } from "./FactoryFxAgentWalletForms";
import { FactoryFxAgentConversionHistory } from "./FactoryFxAgentConversionHistory";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryBooksCatalog, factoryBooksText, FactoryBooksMessage } from "@/i18n/catalog/factory-books";

export function FactoryFxAgentWalletCard(props: { asOf: string; readOnly: boolean; scopeAccountId?: number }) {
  const { t, tNode } = useModuleTranslation(factoryBooksCatalog);
  const {
    accountId,
    accountSearch,
    active,
    canEdit,
    choices,
    convertRate,
    data,
    error,
    eurAmount,
    isLoading,
    notes,
    open,
    rebaselineReason,
    reversalHistory,
    reversalHistoryFailed,
    scopeAccountId,
    setAccountId,
    setAccountSearch,
    setConvertRate,
    setEurAmount,
    setNotes,
    setOpen,
    setRebaselineReason,
    setSettleRate,
    setTargetId,
    setTargetKind,
    setUsdAmount,
    setWalletId,
    settleRate,
    targetId,
    targetKind,
    usdAmount,
    visibleWallets,
    write,
  } = useFactoryFxAgentWalletCardState(props);
  if (error) return <p className="text-sm text-destructive">{t("factory-books.fxAgentAccountData")}</p>;
  const renderButton = () =>
    active.hasOperations ? (
      <p className="text-sm text-destructive">{t("factory-books.fxConversionsOrPayouts")}</p>
    ) : (
      <>
        <p className="text-sm text-muted-foreground">{t("factory-books.thisWalletHasNo")}</p>
        {canEdit && (
          <>
            <Input
              placeholder={t("factory-books.reasonForResettingThe")}
              aria-label={t("factory-books.reasonForFxWallet")}
              maxLength={500}
              value={rebaselineReason}
              onChange={(e) => setRebaselineReason(e.target.value)}
            />
            <Button
              size="sm"
              variant="outline"
              disabled={write.isPending || !rebaselineReason.trim() || Number(active.ledgerBookUsd) <= 0}
              onClick={voidAsync(async () => {
                if (
                  await confirmAction({
                    title: t("factory-books.resetThisUnusedFx"),
                    description: t("factory-books.itWillBeReset"),
                    details: [{ label: t("factory-books.ledgerBalanceUsd"), value: formatFixed(active.ledgerBookUsd) }],
                    confirmText: t("factory-books.resetWallet"),
                    tone: "warning",
                  })
                ) {
                  write.mutate({
                    path: "/api/factory/fx-agent-wallets/" + active.wallet.id + "/rebaseline",
                    body: {
                      expectedOpeningUsd: active.state.usd,
                      expectedLedgerBookUsd: active.ledgerBookUsd,
                      confirmUsdSource: true,
                      reason: rebaselineReason.trim(),
                    },
                  });
                }
              })}
            >
              {t("factory-books.reconcileUnusedUsdWallet")}
            </Button>
          </>
        )}
      </>
    );
  return (
    <Card data-testid="factory-fx-agent-wallets">
      <CardHeader className="pb-3">
        <div className="flex justify-between items-center gap-2">
          <WalletCardTitle />
          {renderWalletToggle(scopeAccountId, setOpen, open)}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {isLoading && <p className="text-sm text-muted-foreground">{t("factory-books.loadingAgentBalances")}</p>}
        {data?.setupRequired && <p className="text-sm text-destructive">{t("factory-books.theReviewedFxAgent")}</p>}
        {!data?.setupRequired &&
          visibleWallets.map((w) => (
            <div
              key={w.wallet.id}
              className="border rounded-md px-3 py-2 flex flex-wrap items-center justify-between gap-2"
            >
              <div className="text-sm font-medium">
                {w.wallet.accountName} <span className="text-muted-foreground">({w.wallet.accountCode})</span>
              </div>
              <div className="flex flex-wrap gap-4 text-sm font-mono">
                <span>USD {formatFixed(w.state.usd)}</span>
                <span>EUR {formatFixed(w.state.eur)}</span>
                <span>
                  {tNode("factory-books.usd", {
                    value: w.currentUsd == null ? t("factory-books.rateRequired") : formatFixed(w.currentUsd),
                  })}
                </span>
                {!w.synchronized && (
                  <span className="text-destructive">{t("factory-books.ledgerMismatchBlocked")}</span>
                )}
              </div>
            </div>
          ))}
        {open && !data?.setupRequired && (
          <div className="space-y-4 border-t pt-4">
            {canEdit && !active && (
              <FactoryFxAgentWalletCardSection
                accountId={accountId}
                accountSearch={accountSearch}
                choices={choices}
                scopeAccountId={scopeAccountId}
                setAccountId={setAccountId}
                setAccountSearch={setAccountSearch}
                write={write}
              />
            )}
            {visibleWallets.length > 0 && renderWalletSelector(scopeAccountId, active, setWalletId, visibleWallets)}
            {!!active && !active.synchronized && (
              <section
                className="space-y-3 rounded-lg border border-destructive/50 p-3"
                data-testid="fx-agent-ledger-reconciliation"
              >
                <h4 className="font-semibold text-sm">{t("factory-books.usdLedgerAndFx")}</h4>
                <p className="text-sm">
                  {tNode("factory-books.walletUsdBookPosted", {
                    totalBookUsd: <strong>USD {formatFixed(active.state.totalBookUsd)}</strong>,
                    ledgerBookUsd: <strong>USD {formatFixed(active.ledgerBookUsd)}</strong>,
                    bookDifferenceUsd: <strong>USD {formatFixed(active.bookDifferenceUsd)}</strong>,
                  })}
                </p>
                {renderButton()}
              </section>
            )}
            {canEdit && active?.synchronized && (
              <FactoryFxAgentWalletForms
                usdAmount={usdAmount}
                setUsdAmount={setUsdAmount}
                convertRate={convertRate}
                setConvertRate={setConvertRate}
                write={write}
                active={active}
                notes={notes}
                eurAmount={eurAmount}
                setEurAmount={setEurAmount}
                settleRate={settleRate}
                setSettleRate={setSettleRate}
                targetKind={targetKind}
                setTargetKind={setTargetKind}
                setTargetId={setTargetId}
                targetId={targetId}
                data={data}
              />
            )}
            {!!active && (
              <FactoryFxAgentConversionHistory
                reversalHistory={reversalHistory}
                reversalHistoryFailed={reversalHistoryFailed}
                canEdit={canEdit}
                active={active}
                write={write}
              />
            )}
            {renderWalletNotes(canEdit, active, notes, setNotes)}
            {!canEdit && <p className="text-xs text-muted-foreground">{t("factory-books.readOnlyHistoricalMode")}</p>}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function renderWalletNotes(
  canEdit: boolean,
  active: ReturnType<typeof useFactoryFxAgentWalletCardState>["active"],
  notes: string,
  setNotes: Dispatch<SetStateAction<string>>
) {
  return (
    canEdit &&
    !!active && (
      <Input
        placeholder={factoryBooksText("factory-books.optionalTransactionNarration")}
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
      />
    )
  );
}

function renderWalletSelector(
  scopeAccountId: number | undefined,
  active: ReturnType<typeof useFactoryFxAgentWalletCardState>["active"],
  setWalletId: Dispatch<SetStateAction<string>>,
  visibleWallets: ReturnType<typeof useFactoryFxAgentWalletCardState>["visibleWallets"]
) {
  return (
    <section className="space-y-2">
      {scopeAccountId == null && (
        <h4 className="text-sm font-semibold">
          <FactoryBooksMessage k="factory-books.chooseAgent" />
        </h4>
      )}
      {scopeAccountId == null && (
        <UnifiedAccountPicker
          value={String(active?.wallet.id || "")}
          onChange={setWalletId}
          options={visibleWallets.map((item) => ({
            value: String(item.wallet.id),
            name: item.wallet.accountName,
          }))}
          placeholder={factoryBooksText("factory-books.chooseAgent")}
          ariaLabel={factoryBooksText("factory-books.chooseAgent")}
          className="h-10"
        />
      )}
      {!!active && (
        <p className="text-xs text-muted-foreground">
          <FactoryBooksMessage
            k="factory-books.eurAvailableHistoricalUsd"
            params={{
              eur: formatFixed(active.state.eur),
              eurBookUsd: formatFixed(active.state.eurBookUsd),
              currentRateUsdPerEur: active.currentRateUsdPerEur || <FactoryBooksMessage k="factory-books.notSet" />,
            }}
          />
        </p>
      )}
    </section>
  );
}

function renderWalletToggle(
  scopeAccountId: number | undefined,
  setOpen: Dispatch<SetStateAction<boolean>>,
  open: boolean
) {
  return (
    scopeAccountId == null && (
      <Button size="sm" variant="outline" onClick={() => setOpen((v) => !v)}>
        {open ? <FactoryBooksMessage k="factory-books.hide" /> : <FactoryBooksMessage k="factory-books.manage" />}
      </Button>
    )
  );
}

function WalletCardTitle() {
  const { t } = useModuleTranslation(factoryBooksCatalog);
  return (
    <div>
      <CardTitle className="text-base">{t("factory-books.fxAgentAccountsUsd")}</CardTitle>
      <CardDescription>{t("factory-books.nativeEurHeldBy")}</CardDescription>
    </div>
  );
}
