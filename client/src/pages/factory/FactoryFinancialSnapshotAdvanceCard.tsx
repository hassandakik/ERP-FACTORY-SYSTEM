// Extracted from ./FactoryFinancialSnapshot.tsx
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { HardHat, ChevronDown, ChevronUp, ExternalLink, Plus, X } from "lucide-react";
import { usd } from "./factoryfinancialsnapshot/utils";
import type { useFactoryFinancialSnapshotPageModel } from "./FactoryFinancialSnapshotPageModel";

export function FactoryFinancialSnapshotAdvanceCard({
  m,
  computed,
}: {
  m: ReturnType<typeof useFactoryFinancialSnapshotPageModel>;
  computed: NonNullable<ReturnType<typeof useFactoryFinancialSnapshotPageModel>["computed"]>;
}) {
  return (
    <Card data-testid="kpi-card-advance">
      <CardContent className="p-4">
        <div className="flex items-start gap-3">
          <button
            className="flex-1 flex items-start gap-3 text-start min-w-0"
            onClick={() => m.setAdvanceExpanded((v) => !v)}
            data-testid="button-expand-advance"
          >
            <div className="mt-0.5 p-2 rounded-md bg-muted shrink-0 text-warning-soft-foreground">
              <HardHat className="h-4 w-4" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs text-muted-foreground font-medium">Worker Advances Outstanding</p>
              <p
                className="text-lg font-semibold font-mono mt-0.5 text-warning-soft-foreground"
                data-testid="value-advance"
              >
                {computed.advanceCount === 0 ? (
                  <span className="text-sm font-normal text-muted-foreground">No accounts selected</span>
                ) : (
                  usd(Math.abs(computed.advanceNet))
                )}
              </p>
              {computed.advanceCount > 0 && (
                <p className="text-xs text-muted-foreground mt-0.5">
                  {computed.advanceCount} account{computed.advanceCount !== 1 ? "s" : ""} · Outstanding advances
                </p>
              )}
            </div>
            <div className="mt-1 text-muted-foreground shrink-0">
              {m.advanceExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </div>
          </button>
          {m.canChangeExistingRecords && (
            <Button
              aria-label="Add"
              size="icon"
              variant="ghost"
              className="shrink-0 mt-0.5"
              onClick={() => {
                m.setPickerFor("advance");
                m.setPickerSearch("");
              }}
              data-testid="button-add-advance-account"
            >
              <Plus className="h-4 w-4" />
            </Button>
          )}
        </div>
        {m.advanceExpanded && computed.advanceList.length > 0 && (
          <div className="mt-3 pt-3 border-t space-y-1">
            {computed.advanceList.map((acct, i) => (
              <div key={acct.id ?? i} className="flex items-center justify-between gap-2 py-1.5 px-2 rounded-md group">
                <button
                  className="flex items-center gap-1.5 min-w-0 text-start hover-elevate rounded-sm flex-1 py-0.5 px-1"
                  onClick={() =>
                    m.navigate(
                      `/factory/accounts?accountId=${acct.id}&accountType=ledger${m.netPosition?.asOf ? `&endDate=${m.netPosition.asOf}` : ""}`
                    )
                  }
                  data-testid={`button-advance-account-${acct.id}`}
                >
                  <ExternalLink className="h-3 w-3 text-muted-foreground shrink-0 opacity-0 group-hover:opacity-100 touch:opacity-100 transition-opacity" />
                  <span className="text-sm text-foreground truncate">{acct.name}</span>
                  {acct.code && <span className="text-xs text-muted-foreground shrink-0">{acct.code}</span>}
                </button>
                <div className="flex items-center gap-1 shrink-0">
                  <span className="text-sm font-mono font-medium text-warning-soft-foreground">
                    {usd(acct.signedBalance)}
                  </span>
                  {m.canChangeExistingRecords && (
                    <Button
                      aria-label="Remove"
                      size="icon"
                      variant="ghost"
                      className="h-6 w-6 opacity-0 group-hover:opacity-100 touch:opacity-100 focus-visible:opacity-100 transition-opacity"
                      onClick={() => m.removeAccountMutation.mutate({ type: "advance", accountId: acct.compositeId })}
                      disabled={m.removeAccountMutation.isPending}
                      data-testid={`button-remove-advance-${acct.id}`}
                    >
                      <X className="h-3 w-3" />
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
        {m.advanceExpanded && computed.advanceList.length === 0 && (
          <p className="mt-3 pt-3 border-t text-xs text-muted-foreground text-center">
            Click + to add advance accounts
          </p>
        )}
      </CardContent>
    </Card>
  );
}
