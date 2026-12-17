import type { Dispatch, SetStateAction } from "react";
import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
// Extracted from ./FactoryFxAgentWalletCard.tsx to keep that module under the source-size cap.
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { confirmAction } from "@/components/ConfirmHost";
import {
  FactoryFxAgentWalletCardSection,
  fmt,
  useFactoryFxAgentWalletCardState,
} from "./useFactoryFxAgentWalletCardState";
import { FactoryFxAgentWalletForms } from "./FactoryFxAgentWalletForms";
import { FactoryFxAgentConversionHistory } from "./FactoryFxAgentConversionHistory";
import { voidAsync } from "@/lib/voidAsync";

export function FactoryFxAgentWalletCard(props: { asOf: string; readOnly: boolean; scopeAccountId?: number }) {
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
    reversalReason,
    scopeAccountId,
    setAccountId,
    setAccountSearch,
    setConvertRate,
    setEurAmount,
    setNotes,
    setOpen,
    setRebaselineReason,
    setReversalReason,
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

  if (error) return <p className="text-sm text-destructive">FX agent account data could not be loaded.</p>;
  return (
    <Card data-testid="factory-fx-agent-wallets">
      <CardHeader className="pb-3">
        <div className="flex justify-between items-center gap-2">
          <div>
            <CardTitle className="text-base">FX Agent Accounts (USD / EUR)</CardTitle>
            <CardDescription>
              Native EUR held by an agent; Net Position values it at the dated Settings rate.
            </CardDescription>
          </div>
          {renderWalletToggle(scopeAccountId, setOpen, open)}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {isLoading && <p className="text-sm text-muted-foreground">Loading agent balances…</p>}
        {data?.setupRequired && (
          <p className="text-sm text-destructive">
            The reviewed FX-agent wallet SQL migration must be applied before this can be used.
          </p>
        )}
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
                <span>USD {fmt(w.state.usd)}</span>
                <span>EUR {fmt(w.state.eur)}</span>
                <span>≈ USD {w.currentUsd == null ? "Rate required" : fmt(w.currentUsd)}</span>
                {!w.synchronized && <span className="text-destructive">Ledger mismatch — blocked</span>}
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
                <h4 className="font-semibold text-sm">USD ledger and FX wallet do not match</h4>
                <p className="text-sm">
                  Wallet USD book: <strong>USD {fmt(active.state.totalBookUsd)}</strong>. Posted account balance:{" "}
                  <strong>USD {fmt(active.ledgerBookUsd)}</strong>. Difference:{" "}
                  <strong>USD {fmt(active.bookDifferenceUsd)}</strong>.
                </p>
                {active.hasOperations ? (
                  <p className="text-sm text-destructive">
                    FX conversions or payouts already exist. Review the ledger changes before any new operation; an
                    existing wallet with movements cannot be reset.
                  </p>
                ) : (
                  <>
                    <p className="text-sm text-muted-foreground">
                      This wallet has no FX transactions. If the posted ledger is still entirely USD, you can restart
                      the wallet from today's posted USD balance. This does not change vouchers, and the previous
                      baseline remains in the audit history. Older dates use the ordinary posted ledger balance.
                    </p>
                    {canEdit && (
                      <>
                        <Input
                          placeholder="Reason for resetting the unused USD baseline (required)"
                          aria-label="Reason for FX wallet baseline reset"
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
                                title: "Reset this unused FX wallet?",
                                description:
                                  "It will be reset to the current posted ledger balance. Its activation date will become today. Existing vouchers are unchanged.",
                                details: [{ label: "Ledger balance (USD)", value: fmt(active.ledgerBookUsd) }],
                                confirmText: "Reset wallet",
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
                          Reconcile unused USD wallet
                        </Button>
                      </>
                    )}
                  </>
                )}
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
                canEdit={canEdit}
                active={active}
                reversalReason={reversalReason}
                setReversalReason={setReversalReason}
                write={write}
              />
            )}
            {renderWalletNotes(canEdit, active, notes, setNotes)}
            {!canEdit && (
              <p className="text-xs text-muted-foreground">
                Read-only: historical mode or role without FX settlement permission.
              </p>
            )}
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
      <Input placeholder="Optional transaction narration" value={notes} onChange={(e) => setNotes(e.target.value)} />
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
      {scopeAccountId == null && <h4 className="text-sm font-semibold">Choose agent</h4>}
      {scopeAccountId == null && (
        <UnifiedAccountPicker
          value={String(active?.wallet.id || "")}
          onChange={setWalletId}
          options={visibleWallets.map((item) => ({
            value: String(item.wallet.id),
            name: item.wallet.accountName,
          }))}
          placeholder="Choose agent"
          ariaLabel="Choose agent"
          className="h-10"
        />
      )}
      {!!active && (
        <p className="text-xs text-muted-foreground">
          EUR available: {fmt(active.state.eur)}. Historical USD basis: {fmt(active.state.eurBookUsd)}. Settings EUR
          rate: {active.currentRateUsdPerEur || "Not set"}.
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
        {open ? "Hide" : "Manage"}
      </Button>
    )
  );
}
