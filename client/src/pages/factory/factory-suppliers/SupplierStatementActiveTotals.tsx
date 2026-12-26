// Extracted from ./SupplierStatement.tsx
import { formatKg } from "@/lib/format";
import { StatementResponse } from "./factorySupplierTypes";
import type { deriveSupplierStatementView } from "./supplierStatementView";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySuppliersCatalog, factorySuppliersText } from "@/i18n/catalog/factory-suppliers";

export function SupplierStatementActiveTotals({
  isBrokerStatement,
  activeContainerCount,
  statementData,
  sv,
}: {
  isBrokerStatement: boolean;
  activeContainerCount: number;
  statementData: StatementResponse;
  sv: ReturnType<typeof deriveSupplierStatementView>;
}) {
  const { t, tNode } = useModuleTranslation(factorySuppliersCatalog);
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
      {!isBrokerStatement && (
        <>
          <div className="rounded-xl border p-4">
            <div className="text-xs text-muted-foreground">{t("factory-suppliers.activeContainers")}</div>
            <div className="text-xl font-bold mt-1" data-testid="text-statement-total-containers">
              {activeContainerCount}
              {statementData.summary.totalContainers > activeContainerCount && (
                <span className="text-sm font-normal text-muted-foreground ms-1">
                  {tNode("factory-suppliers.total", { totalContainers: statementData.summary.totalContainers })}
                </span>
              )}
            </div>
          </div>
          <div className="rounded-xl border p-4">
            <div className="text-xs text-muted-foreground">{t("factory-suppliers.activeWeight")}</div>
            <div className="text-xl font-bold mt-1" data-testid="text-statement-total-kg">
              {formatKg(String(sv.activeKg.toFixed(3)), 0)}
            </div>
          </div>
        </>
      )}
      {Object.entries(sv.ownMap).map(([cc, v]) =>
        sv.renderBalCard(
          cc,
          v.own,
          factorySuppliersText("factory-suppliers.netBalance"),
          "text-statement-balance",
          v.totalFreight
        )
      )}
    </div>
  );
}
