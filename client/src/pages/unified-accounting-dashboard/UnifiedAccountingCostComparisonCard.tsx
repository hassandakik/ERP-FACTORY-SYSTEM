// Extracted from ./UnifiedAccountingDashboard.tsx
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Value, money } from "./UnifiedAccountingDashboardTypes";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { Dashboard } from "@/pages/unified-accounting-dashboard/UnifiedAccountingDashboardTypes";
import type { useUnifiedAccountingDashboardState } from "./useUnifiedAccountingDashboardState";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";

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
  return (
    <Card>
      <CardHeader>
        <CardTitle>Operational cost versus booked inventory</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm font-medium">
          Booked net assets do not include any added management inventory figure. Operational stock is a distinct
          memorandum, not a balancing journal.
        </p>
        {!showOperations && (
          <Button variant="outline" onClick={() => setShowOperations(true)}>
            Load operational stock at recorded cost
          </Button>
        )}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
          <Value label="Stock accounts already recognized in ledger" value={x.operations.bookedStockAssetUsd} />
          {x.operations.erpStock && (
            <Value
              label={
                x.operations.erpStock.asOfBasis === "as-of"
                  ? "ERP stock at replayed historical cost"
                  : "ERP stock at current recorded cost"
              }
              value={x.operations.erpStock.costUsd}
            />
          )}
          {x.operations.factoryStock && (
            <>
              <Value label="Factory raw stock cost" value={x.operations.factoryStock.rawUsd} />
              <Value label="Factory work-in-progress cost" value={x.operations.factoryStock.wipUsd} />
              <Value label="Factory finished bales cost" value={x.operations.factoryStock.finishedUsd} />
              <Value label="Factory stock cost total (current only)" value={x.operations.factoryStock.totalUsd} />
            </>
          )}
          {x.operations.managementCostCandidateUsd !== null && (
            <Value
              label="ERP + Factory operational cost (current-date memo only)"
              value={x.operations.managementCostCandidateUsd}
            />
          )}
        </div>
        {x.operations.managementCostCandidateBasis === "WITHHELD_MIXED_DATES" && (
          <p className="text-sm text-destructive">
            Combined management stock cost withheld: the ERP value is historical, but the Factory value is current. They
            cannot form a valid total for the selected accounting date.
          </p>
        )}
        {x.operations.managementCostCandidateBasis === "WITHHELD_INCOMPLETE_COST" && (
          <p className="text-sm text-destructive">
            Combined management stock cost withheld because ERP or Factory cost evidence is incomplete.
          </p>
        )}
        {x.operations.factoryStock && (
          <p className="text-sm text-muted-foreground">
            {x.operations.factoryStock.reservedForOrders.bales} reserved/open-order bales and{" "}
            {x.operations.factoryStock.soldNotInvoiced.bales} sold-not-invoiced bales are included at their recorded
            costs, not recognized as customer COGS before finalization.
          </p>
        )}
        {x.operations.factoryStock && x.operations.factoryStock.unvaluedCount > 0 && (
          <p className="text-sm text-destructive">
            Factory has {x.operations.factoryStock.unvaluedCount}
            unvalued raw/mix/bale cost sources. The stock cost total is incomplete.
          </p>
        )}
        {showOperations && (
          <p className="text-sm text-muted-foreground">
            ERP costing: {x.operations.erpStock?.asOfBasis ?? "not available"} · Factory costing: current only.
            Perpetual stock ledger cutover at date:
            {x.operations.perpetualStockLedgerActiveAsOf ? " Active" : " Not active"}.
          </p>
        )}
        {showOperations && x.operations.glToOperationalAtCost.length > 0 && (
          <div className="border-t pt-3 space-y-3">
            <h3 className="font-semibold">Cost sub-ledger versus booked GL — diagnostic only</h3>
            <p className="text-xs text-muted-foreground">
              Only an active perpetual cutover and matching dated, complete cost records make a financial GL-to-stock
              comparison meaningful. Blank differences are intentionally not estimated.
            </p>
            <div className="overflow-x-auto">
              <MobileCardsTable className="w-full text-sm">
                <thead>
                  <tr className="border-b text-start">
                    <th className="p-2">Account</th>
                    <th className="p-2 text-end">Booked GL USD</th>
                    <th className="p-2 text-end">Stock cost USD</th>
                    <th className="p-2 text-end">Difference USD</th>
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
                        {line.comparable && line.differenceUsd !== null ? money(line.differenceUsd) : "Not comparable"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </MobileCardsTable>
            </div>
            <p className="text-xs text-muted-foreground">
              Reconciliation differences are flags for source review; this dashboard never posts an adjustment or
              activates inventory cutover.
            </p>
          </div>
        )}
        <div className="border-t pt-3 space-y-2">
          <p className="font-semibold text-sm">Stock in Selling Value — management mode</p>
          <p className="text-sm text-muted-foreground">
            Selling valuation is available in the existing Factory Net Position report, with its persisted Cost/Selling
            selection. It is not inserted into book value, financial net assets or historical COGS here. The original
            management screen may use a separately selected or pinned Factory company; never compare its totals to this
            dashboard without independently verifying company ownership.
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
            Open existing management Net Position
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
