import { TabsContent } from "@/components/ui/tabs";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Value } from "./UnifiedAccountingDashboardTypes";
import { Details, type useUnifiedAccountingDashboardState } from "./useUnifiedAccountingDashboardState";

type Dashboard = ReturnType<typeof useUnifiedAccountingDashboardState>;
type AccountingData = NonNullable<Dashboard["x"]>;
export function renderAccountingControls({ tab, x, nav }: Pick<Dashboard, "tab" | "nav"> & { x: AccountingData }) {
  return (
    tab === "controls" && (
      <TabsContent value="controls">
        <Card>
          <CardHeader>
            <CardTitle>Reconciliation and accounting controls</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <Value label="Trial balance difference" value={x.financialPosition.trialBalanceDifferenceUsd} />
              <Value
                label="Assets − liabilities − equity (before unclassified)"
                value={x.financialPosition.reportedBalanceSheetDifferenceUsd}
              />
              <Value label="Remaining ledger residual" value={x.financialPosition.unexplainedDifferenceUsd} />
              <Value
                label="Cash-flow classification difference"
                value={x.performance.cashFlowClassificationDifferenceUsd}
              />
              <div>
                <p className="text-xs text-muted-foreground">Inventory posting cutover globally ready</p>
                <p className="font-semibold">{x.controls.perpetualPostingGloballyReady ? "Yes" : "No"}</p>
              </div>
              <div className="col-span-2 sm:col-span-4 text-sm">
                Historical FX compatibility check:{" "}
                {x.historicalFx.legacyCompatibilityMode
                  ? "Legacy compatibility only — historical USD conversion is NOT verified"
                  : x.historicalFx.ready
                    ? "No tracked missing rows (not certified)"
                    : x.historicalFx.unresolvedEntryCount + " source line(s) missing historical USD base"}
                .<p className="text-xs text-muted-foreground">{x.historicalFx.caveat}</p>
              </div>
            </div>
            {x.controls.blockers.map((w, i) => (
              <p key={i} className="text-sm text-destructive">
                {w}
              </p>
            ))}
            {x.controls.warnings.map((w, i) => (
              <p key={i} className="text-sm">
                {w}
              </p>
            ))}
            <Details title="Largest recognized assets" rows={x.drilldown.topAssetAccounts} />
            <Details title="Largest recognized liabilities" rows={x.drilldown.topLiabilities} />
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => nav("/accounting/fiscal-review")}>
                Fiscal closing controls
              </Button>
              <Button variant="outline" onClick={() => nav("/accounting/history")}>
                Historical accounting
              </Button>
              <Button variant="outline" onClick={() => nav("/accounting/statements")}>
                Detailed statement
              </Button>
              <Button variant="outline" onClick={() => nav("/accounting/consolidation")}>
                Intercompany workpaper
              </Button>
            </div>
            <AccountingDisclosures data={x} />
          </CardContent>
        </Card>
      </TabsContent>
    )
  );
}

function AccountingDisclosures({ data }: { data: AccountingData }) {
  return (
    <div className="space-y-2 border-t pt-3">
      <h3 className="font-semibold">Accounting source disclosures</h3>
      {data.disclosures.map((line, i) => (
        <p key={i} className="text-xs text-muted-foreground">
          {line}
        </p>
      ))}
    </div>
  );
}
