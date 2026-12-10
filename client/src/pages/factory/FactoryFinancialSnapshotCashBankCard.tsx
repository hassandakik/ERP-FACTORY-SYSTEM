// Extracted from ./FactoryFinancialSnapshotAccounts.tsx
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Wallet, ChevronDown, ChevronUp, ExternalLink, Plus, X } from "lucide-react";
import { usd } from "./factoryfinancialsnapshot/utils";
import type { FactoryFinancialSnapshotPageModel } from "./FactoryFinancialSnapshotPageModel";

export function FactoryFinancialSnapshotCashBankCard({
  m,
  computed,
}: {
  m: { m: FactoryFinancialSnapshotPageModel }["m"];
  computed: NonNullable<{ m: FactoryFinancialSnapshotPageModel }["m"]["computed"]>;
}) {
  return (
    <Card data-testid="kpi-card-cash-bank">
      <CardContent className="p-4">
        <div className="flex items-start gap-3">
          <button
            className="flex-1 flex items-start gap-3 text-start min-w-0"
            onClick={() => m.setCashBankExpanded((v) => !v)}
            data-testid="button-expand-cash-bank"
          >
            <div
              className={`mt-0.5 p-2 rounded-md bg-muted shrink-0 ${computed.cashBankTotal >= 0 ? "text-success-soft-foreground" : "text-destructive-soft-foreground"}`}
            >
              <Wallet className="h-4 w-4" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs text-muted-foreground font-medium">Cash & Bank</p>
              <p
                className={`text-lg font-semibold font-mono mt-0.5 ${computed.cashBankTotal >= 0 ? "text-success-soft-foreground" : "text-destructive-soft-foreground"}`}
                data-testid="value-cash-bank"
              >
                {computed.cashBankCount === 0 ? (
                  <span className="text-sm font-normal text-muted-foreground">No accounts selected</span>
                ) : (
                  usd(computed.cashBankTotal)
                )}
              </p>
              {computed.cashBankCount > 0 && (
                <p className="text-xs text-muted-foreground mt-0.5">
                  {computed.cashBankCount} account{computed.cashBankCount !== 1 ? "s" : ""}
                </p>
              )}
            </div>
            <div className="mt-1 text-muted-foreground shrink-0">
              {m.cashBankExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </div>
          </button>
          {m.canChangeExistingRecords && (
            <Button
              aria-label="Add"
              size="icon"
              variant="ghost"
              className="shrink-0 mt-0.5"
              onClick={() => {
                m.setPickerFor("cashbank");
                m.setPickerSearch("");
              }}
              data-testid="button-add-cashbank-account"
            >
              <Plus className="h-4 w-4" />
            </Button>
          )}
        </div>
        {m.cashBankExpanded && computed.cashBankList.length > 0 && (
          <div className="mt-3 pt-3 border-t space-y-1">
            {computed.cashBankList.map((acct, i) => (
              <div key={acct.id ?? i} className="flex items-center justify-between gap-2 py-1.5 px-2 rounded-md group">
                <button
                  className="flex items-center gap-1.5 min-w-0 text-start hover-elevate rounded-sm flex-1 py-0.5 px-1"
                  onClick={() =>
                    m.navigate(
                      `/factory/accounts?accountId=${acct.id}&accountType=ledger${m.netPosition?.asOf ? `&endDate=${m.netPosition.asOf}` : ""}`
                    )
                  }
                  data-testid={`button-cashbank-account-${acct.id}`}
                >
                  <ExternalLink className="h-3 w-3 text-muted-foreground shrink-0 opacity-0 group-hover:opacity-100 touch:opacity-100 transition-opacity" />
                  <span className="text-sm text-foreground truncate">{acct.name}</span>
                  {acct.code && <span className="text-xs text-muted-foreground shrink-0">{acct.code}</span>}
                </button>
                <div className="flex items-center gap-1 shrink-0">
                  <span
                    className={`text-sm font-mono font-medium ${acct.signedBalance >= 0 ? "text-success-soft-foreground" : "text-destructive-soft-foreground"}`}
                  >
                    {usd(acct.signedBalance)}
                  </span>
                  {m.canChangeExistingRecords && (
                    <Button
                      aria-label="Remove"
                      size="icon"
                      variant="ghost"
                      className="h-6 w-6 opacity-0 group-hover:opacity-100 touch:opacity-100 focus-visible:opacity-100 transition-opacity"
                      onClick={() => m.removeAccountMutation.mutate({ type: "cashbank", accountId: acct.compositeId })}
                      disabled={m.removeAccountMutation.isPending}
                      data-testid={`button-remove-cashbank-${acct.id}`}
                    >
                      <X className="h-3 w-3" />
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
        {m.cashBankExpanded && computed.cashBankList.length === 0 && (
          <p className="mt-3 pt-3 border-t text-xs text-muted-foreground text-center">
            Click + to add cash & bank accounts
          </p>
        )}
      </CardContent>
    </Card>
  );
}
