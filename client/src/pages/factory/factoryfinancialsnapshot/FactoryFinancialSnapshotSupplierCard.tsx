// Extracted from ./FactoryFinancialSnapshot.tsx
import { Card, CardContent } from "@/components/ui/card";
import { TrendingDown, ChevronDown, ChevronUp } from "lucide-react";
import { usd } from "./utils";
import type { useFactoryFinancialSnapshotPageModel } from "./FactoryFinancialSnapshotPageModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryBooksCatalog } from "@/i18n/catalog/factory-books";

export function FactoryFinancialSnapshotSupplierCard({
  m,
  computed,
}: {
  m: ReturnType<typeof useFactoryFinancialSnapshotPageModel>;
  computed: NonNullable<ReturnType<typeof useFactoryFinancialSnapshotPageModel>["computed"]>;
}) {
  const { t, tNode } = useModuleTranslation(factoryBooksCatalog);
  return (
    <Card data-testid="kpi-card-supplier">
      <CardContent className="p-4">
        <button
          className="w-full text-start"
          onClick={() => m.setSupplierExpanded((v) => !v)}
          data-testid="button-expand-supplier"
        >
          <div className="flex items-start gap-3">
            <div className="mt-0.5 p-2 rounded-md bg-muted shrink-0 text-destructive-soft-foreground">
              <TrendingDown className="h-4 w-4" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs text-muted-foreground font-medium">{t("factory-books.supplierBalances")}</p>
              <p
                className="text-lg font-semibold font-mono mt-0.5 text-destructive-soft-foreground"
                data-testid="value-supplier"
              >
                {usd(computed.supplierNet)}
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">
                {tNode("factory-books.suppliersOwedToSuppliers", {
                  count: Number(computed.supplierCount),
                  supplierCount: computed.supplierCount,
                })}
                {(m.netPosition?.supplierOverpayments ?? 0) > 0 && (
                  <span className="text-success-soft-foreground">
                    {" "}
                    {tNode("factory-books.overpaidRecoverable", { usd: usd(m.netPosition?.supplierOverpayments ?? 0) })}
                  </span>
                )}
              </p>
            </div>
            <div className="mt-1 text-muted-foreground shrink-0">
              {m.supplierExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </div>
          </div>
        </button>
        {m.supplierExpanded && computed.supplierList.length > 0 && <OverpaidSection computed={computed} />}
        {m.supplierExpanded && computed.supplierList.length === 0 && (
          <p className="mt-3 pt-3 border-t text-xs text-muted-foreground text-center">
            {t("factory-books.noSupplierBalancesFound")}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function OverpaidSection({
  computed,
}: {
  computed: NonNullable<ReturnType<typeof useFactoryFinancialSnapshotPageModel>["computed"]>;
}) {
  const { t } = useModuleTranslation(factoryBooksCatalog);
  return (
    <div className="mt-3 pt-3 border-t space-y-1">
      {computed.supplierList.map((s, i) => (
        <div key={i} className="py-1.5 px-2 rounded-md">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm text-foreground truncate">
              {s.name}
              {s.overpaid && (
                <span className="ms-1 text-xs text-success-soft-foreground">{t("factory-books.overpaid")}</span>
              )}
            </span>
            <span
              className={`text-sm font-mono font-medium shrink-0 ${s.overpaid ? "text-success-soft-foreground" : "text-destructive-soft-foreground"}`}
            >
              {usd(Math.abs(s.value))}
            </span>
          </div>
          {s.breakdown && s.breakdown.length > 0 && (
            <div className="mt-1 ps-2 space-y-0.5">
              {s.breakdown.map((b, bi) => (
                <div key={bi} className="flex items-center justify-between gap-2">
                  <span className="text-xs text-muted-foreground truncate">{b.label}</span>
                  <span className="text-xs text-muted-foreground shrink-0">
                    {b.native} ≈ {usd(b.usd)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
