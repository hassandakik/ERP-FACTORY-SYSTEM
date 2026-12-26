import { TabsContent } from "@/components/ui/tabs";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Value } from "./UnifiedAccountingDashboardTypes";
import { Details, type useUnifiedAccountingDashboardState } from "./useUnifiedAccountingDashboardState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import {
  unifiedAccountingDashboardCatalog,
  unifiedAccountingDashboardText,
  UnifiedAccountingDashboardMessage,
} from "@/i18n/catalog/unified-accounting-dashboard";

type Dashboard = ReturnType<typeof useUnifiedAccountingDashboardState>;
type AccountingData = NonNullable<Dashboard["x"]>;
export function renderAccountingControls({ tab, x, nav }: Pick<Dashboard, "tab" | "nav"> & { x: AccountingData }) {
  return (
    tab === "controls" && (
      <TabsContent value="controls">
        <Card>
          <CardHeader>
            <CardTitle>
              <UnifiedAccountingDashboardMessage k="unified-accounting-dashboard.reconciliationAndAccountingCon" />
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <Value
                label={unifiedAccountingDashboardText("unified-accounting-dashboard.trialBalanceDifference")}
                value={x.financialPosition.trialBalanceDifferenceUsd}
              />
              <Value
                label={unifiedAccountingDashboardText("unified-accounting-dashboard.assetsLiabilitiesEquityBefore")}
                value={x.financialPosition.reportedBalanceSheetDifferenceUsd}
              />
              <Value
                label={unifiedAccountingDashboardText("unified-accounting-dashboard.remainingLedgerResidual")}
                value={x.financialPosition.unexplainedDifferenceUsd}
              />
              <Value
                label={unifiedAccountingDashboardText("unified-accounting-dashboard.cashFlowClassificationDifferen")}
                value={x.performance.cashFlowClassificationDifferenceUsd}
              />
              <div>
                <p className="text-xs text-muted-foreground">
                  <UnifiedAccountingDashboardMessage k="unified-accounting-dashboard.inventoryPostingCutoverGloball" />
                </p>
                <p className="font-semibold">
                  {x.controls.perpetualPostingGloballyReady ? (
                    <UnifiedAccountingDashboardMessage k="unified-accounting-dashboard.yes" />
                  ) : (
                    <UnifiedAccountingDashboardMessage k="unified-accounting-dashboard.no" />
                  )}
                </p>
              </div>
              <HistoricalFxStatus historicalFx={x.historicalFx} />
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
            <Details
              title={unifiedAccountingDashboardText("unified-accounting-dashboard.largestRecognizedAssets")}
              rows={x.drilldown.topAssetAccounts}
            />
            <Details
              title={unifiedAccountingDashboardText("unified-accounting-dashboard.largestRecognizedLiabilities")}
              rows={x.drilldown.topLiabilities}
            />
            <AccountingControlLinks nav={nav} />
            <AccountingDisclosures data={x} />
          </CardContent>
        </Card>
      </TabsContent>
    )
  );
}

function AccountingControlLinks({ nav }: { nav: (url: string) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      <Button variant="outline" onClick={() => nav("/accounting/fiscal-review")}>
        <UnifiedAccountingDashboardMessage k="unified-accounting-dashboard.fiscalClosingControls" />
      </Button>
      <Button variant="outline" onClick={() => nav("/accounting/history")}>
        <UnifiedAccountingDashboardMessage k="unified-accounting-dashboard.historicalAccounting" />
      </Button>
      <Button variant="outline" onClick={() => nav("/accounting/statements")}>
        <UnifiedAccountingDashboardMessage k="unified-accounting-dashboard.detailedStatement" />
      </Button>
      <Button variant="outline" onClick={() => nav("/accounting/consolidation")}>
        <UnifiedAccountingDashboardMessage k="unified-accounting-dashboard.intercompanyWorkpaper" />
      </Button>
    </div>
  );
}

function AccountingDisclosures({ data }: { data: AccountingData }) {
  const { t } = useModuleTranslation(unifiedAccountingDashboardCatalog);
  return (
    <div className="space-y-2 border-t pt-3">
      <h3 className="font-semibold">{t("unified-accounting-dashboard.accountingSourceDisclosures")}</h3>
      {data.disclosures.map((line, i) => (
        <p key={i} className="text-xs text-muted-foreground">
          {line}
        </p>
      ))}
    </div>
  );
}

function HistoricalFxStatus({ historicalFx }: Pick<AccountingData, "historicalFx">) {
  return (
    <div className="col-span-2 sm:col-span-4 text-sm">
      <UnifiedAccountingDashboardMessage
        k="unified-accounting-dashboard.historicalFxCompatibilityCheck"
        params={{
          value: historicalFx.legacyCompatibilityMode ? (
            <UnifiedAccountingDashboardMessage k="unified-accounting-dashboard.legacyCompatibilityOnlyHistori" />
          ) : historicalFx.ready ? (
            <UnifiedAccountingDashboardMessage k="unified-accounting-dashboard.noTrackedMissingRows" />
          ) : (
            unifiedAccountingDashboardText("unified-accounting-dashboard.unresolvedentrycountSourceLineSMissing", {
              unresolvedEntryCount: historicalFx.unresolvedEntryCount,
            })
          ),
        }}
      />
      <p className="text-xs text-muted-foreground">{historicalFx.caveat}</p>
    </div>
  );
}
