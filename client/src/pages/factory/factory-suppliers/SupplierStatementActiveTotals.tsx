// Extracted from ./SupplierStatement.tsx
import { StatementResponse } from "./factorySupplierTypes";
import type { deriveSupplierStatementView } from "./supplierStatementView";

export function SupplierStatementActiveTotals({
  isBrokerStatement,
  activeContainerCount,
  statementData,
  formatKg,
  sv,
}: {
  isBrokerStatement: boolean;
  activeContainerCount: number;
  statementData: StatementResponse;
  formatKg: (val: string) => string;
  sv: ReturnType<typeof deriveSupplierStatementView>;
}) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
      {!isBrokerStatement && (
        <>
          <div className="rounded-xl border p-4">
            <div className="text-xs text-muted-foreground">Active Containers</div>
            <div className="text-xl font-bold mt-1" data-testid="text-statement-total-containers">
              {activeContainerCount}
              {statementData.summary.totalContainers > activeContainerCount && (
                <span className="text-sm font-normal text-muted-foreground ms-1">
                  / {statementData.summary.totalContainers} total
                </span>
              )}
            </div>
          </div>
          <div className="rounded-xl border p-4">
            <div className="text-xs text-muted-foreground">Active Weight</div>
            <div className="text-xl font-bold mt-1" data-testid="text-statement-total-kg">
              {formatKg(String(sv.activeKg.toFixed(3)))}
            </div>
          </div>
        </>
      )}
      {Object.entries(sv.ownMap).map(([cc, v]) =>
        sv.renderBalCard(cc, v.own, "Net Balance", "text-statement-balance", v.totalFreight)
      )}
    </div>
  );
}
