// Extracted from ./UnifiedAccountingDashboard.tsx
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Value, money } from "./UnifiedAccountingDashboardTypes";
import type { Dispatch, SetStateAction } from "react";
import type { Dashboard } from "@/pages/unified-accounting-dashboard/UnifiedAccountingDashboardTypes";
import type { useUnifiedAccountingDashboardState } from "./useUnifiedAccountingDashboardState";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { unifiedAccountingDashboardCatalog } from "@/i18n/catalog/unified-accounting-dashboard";

export function UnifiedAccountingCostComparisonCard({
  showOperations,
  setShowOperations,
  x,
  go,
  prefix,
}: {
  showOperations: boolean;
  setShowOperations: Dispatch<SetStateAction<boolean>>;
  x: Dashboard;
  go: ReturnType<typeof useUnifiedAccountingDashboardState>["go"];
  prefix: string;
}) {
  const { t, tNode } = useModuleTranslation(unifiedAccountingDashboardCatalog);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("unified-accounting-dashboard.operationalCostVersusBooked")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm font-medium">{t("unified-accounting-dashboard.bookedNetAssetsDo")}</p>
        {!showOperations && (
          <Button variant="outline" onClick={() => setShowOperations(true)}>
            {t("unified-accounting-dashboard.loadOperationalStockAt")}
          </Button>
        )}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
          <Value
            label={t("unified-accounting-dashboard.stockAccountsAlreadyRecognized")}
            value={x.operations.bookedStockAssetUsd}
          />
          {x.operations.erpStock && (
            <Value
              label={
                x.operations.erpStock.asOfBasis === "as-of"
                  ? t("unified-accounting-dashboard.erpStockAtReplayed")
                  : t("unified-accounting-dashboard.erpStockAtCurrent")
              }
              value={x.operations.erpStock.costUsd}
            />
          )}
          {x.operations.factoryStock && (
            <>
              <Value
                label={t("unified-accounting-dashboard.factoryRawStockCost")}
                value={x.operations.factoryStock.rawUsd}
              />
              <Value
                label={t("unified-accounting-dashboard.factoryWorkInProgress")}
                value={x.operations.factoryStock.wipUsd}
              />
              <Value
                label={t("unified-accounting-dashboard.factoryFinishedBalesCost")}
                value={x.operations.factoryStock.finishedUsd}
              />
              <Value
                label={t("unified-accounting-dashboard.factoryStockCostTotal")}
                value={x.operations.factoryStock.totalUsd}
              />
            </>
          )}
          {x.operations.managementCostCandidateUsd !== null && (
            <Value
              label={t("unified-accounting-dashboard.erpFactoryOperationalCost")}
              value={x.operations.managementCostCandidateUsd}
            />
          )}
        </div>
        {x.operations.managementCostCandidateBasis === "WITHHELD_MIXED_DATES" && (
          <p className="text-sm text-destructive">{t("unified-accounting-dashboard.combinedManagementStockCost")}</p>
        )}
        {x.operations.managementCostCandidateBasis === "WITHHELD_INCOMPLETE_COST" && (
          <p className="text-sm text-destructive">{t("unified-accounting-dashboard.combinedManagementStockCost2")}</p>
        )}
        {x.operations.factoryStock && (
          <p className="text-sm text-muted-foreground">
            {tNode("unified-accounting-dashboard.reservedOpenOrderBales", {
              bales: x.operations.factoryStock.reservedForOrders.bales,
              bales2: x.operations.factoryStock.soldNotInvoiced.bales,
            })}
          </p>
        )}
        {x.operations.factoryStock && x.operations.factoryStock.unvaluedCount > 0 && (
          <p className="text-sm text-destructive">
            {tNode("unified-accounting-dashboard.factoryHasUnvaluedRaw", {
              unvaluedCount: x.operations.factoryStock.unvaluedCount,
            })}
          </p>
        )}
        {showOperations && (
          <p className="text-sm text-muted-foreground">
            {tNode("unified-accounting-dashboard.erpCostingFactoryCosting", {
              asOfBasis: x.operations.erpStock?.asOfBasis ?? t("unified-accounting-dashboard.notAvailable"),
              value: x.operations.perpetualStockLedgerActiveAsOf
                ? ` ${t("unified-accounting-dashboard.active")}`
                : ` ${t("unified-accounting-dashboard.notActive")}`,
            })}
          </p>
        )}
        {showOperations && x.operations.glToOperationalAtCost.length > 0 && (
          <div className="border-t pt-3 space-y-3">
            <h3 className="font-semibold">{t("unified-accounting-dashboard.costSubLedgerVersus")}</h3>
            <p className="text-xs text-muted-foreground">{t("unified-accounting-dashboard.onlyAnActivePerpetual")}</p>
            <CostSubledgerTable x={x} />
            <p className="text-xs text-muted-foreground">
              {t("unified-accounting-dashboard.reconciliationDifferencesAreFl")}
            </p>
          </div>
        )}
        <div className="border-t pt-3 space-y-2">
          <p className="font-semibold text-sm">{t("unified-accounting-dashboard.stockInSellingValue")}</p>
          <p className="text-sm text-muted-foreground">
            {t("unified-accounting-dashboard.sellingValuationIsAvailable")}
          </p>
          <Button
            variant="outline"
            onClick={() =>
              go(
                prefix === "/factory"
                  ? "/factory/intelligence/financial-hub"
                  : prefix === "/properties"
                    ? "/properties/net-position-details"
                    : "/net-position-details"
              )
            }
          >
            {t("unified-accounting-dashboard.openExistingManagementNet")}
          </Button>
        </div>
        {x.operations.warnings.map((w, i) => (
          <p key={i} className="text-xs text-muted-foreground">
            {w}
          </p>
        ))}
      </CardContent>
    </Card>
  );
}

function CostSubledgerTable({ x }: { x: Dashboard }) {
  const { t } = useModuleTranslation(unifiedAccountingDashboardCatalog);
  return (
    <div className="overflow-x-auto">
      <MobileCardsTable className="w-full text-sm">
        <thead>
          <tr className="border-b text-start">
            <th className="p-2">{t("unified-accounting-dashboard.account")}</th>
            <th className="p-2 text-end">{t("unified-accounting-dashboard.bookedGlUsd")}</th>
            <th className="p-2 text-end">{t("unified-accounting-dashboard.stockCostUsd")}</th>
            <th className="p-2 text-end">{t("unified-accounting-dashboard.differenceUsd")}</th>
          </tr>
        </thead>
        <tbody>
          {x.operations.glToOperationalAtCost.map((line) => (
            <tr key={line.accountCode} className="border-b">
              <td className="p-2">
                {line.accountCode}
                <div className="text-xs text-muted-foreground">{line.reason}</div>
              </td>
              <td className="p-2 text-end tabular-nums">{money(line.bookedGlUsd)}</td>
              <td className="p-2 text-end tabular-nums">
                {line.operationalCostUsd === null ? "—" : money(line.operationalCostUsd)}
              </td>
              <td className="p-2 text-end tabular-nums">
                {line.comparable && line.differenceUsd !== null
                  ? money(line.differenceUsd)
                  : t("unified-accounting-dashboard.notComparable")}
              </td>
            </tr>
          ))}
        </tbody>
      </MobileCardsTable>
    </div>
  );
}
