// Extracted from ./FactorySupplierStatement.tsx
import { DollarSign, TrendingUp } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import type { CurrencyGroup } from "../factory-suppliers/factorySupplierTypes";
import { formatNumber } from "@/lib/formatNumber";
import type { useFactorySupplierStatementState } from "./useFactorySupplierStatementState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySuppliersCatalog } from "@/i18n/catalog/factory-suppliers";

export function FactorySupplierStatementUsdEstimate({
  currenciesInStatement,
  estimatedRates,
  setEstimatedRates,
  statement,
  getRate,
  estimatedUsdTotal,
}: {
  currenciesInStatement: string[];
  estimatedRates: Record<string, string>;
  setEstimatedRates: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  statement: ReturnType<typeof useFactorySupplierStatementState>["statement"];
  getRate: (cc: string) => number;
  estimatedUsdTotal: ReturnType<typeof useFactorySupplierStatementState>["estimatedUsdTotal"];
}) {
  const { t, tNode } = useModuleTranslation(factorySuppliersCatalog);
  return (
    <Card>
      <UsdEstimateHeader />
      <CardContent>
        <p className="text-sm text-muted-foreground mb-4">{t("factory-suppliers.approximateUsdEquivalentOf")}</p>

        {currenciesInStatement.length > 0 && (
          <div className="grid grid-cols-2 gap-3 mb-4 max-w-sm">
            {currenciesInStatement.map((cc) => (
              <div key={cc} className="space-y-1">
                <Label className="text-xs text-muted-foreground">{tNode("factory-suppliers.t1Usd", { cc })}</Label>
                <NumericInput
                  aria-label={t("factory-suppliers.t1Usd", { cc: String(cc) })}
                  placeholder="0.00"
                  value={estimatedRates[cc] || ""}
                  onChange={(e) => setEstimatedRates((prev) => ({ ...prev, [cc]: e.target.value }))}
                  data-testid={`input-est-rate-${cc}`}
                />
              </div>
            ))}
          </div>
        )}

        <div className="space-y-2 text-sm">
          {statement.currencyGroups.map((g: CurrencyGroup) => {
            const rate = getRate(g.currencyCode);
            // Use netPayable = outstanding balance owed to this goods supplier
            const outstanding = parseFloat(g.netPayable || "0");
            const usdEq = outstanding * rate;
            return (
              <div key={g.currencyCode} className="flex justify-between gap-8 max-w-sm text-muted-foreground">
                <span>
                  {formatNumber(outstanding)} {g.currencyCode}
                  <span className="text-xs ms-1">{t("factory-suppliers.outstanding")}</span>
                  {rate ? ` × ${rate}` : ""}
                </span>
                <span className="font-mono">
                  {rate ? t("factory-suppliers.usd", { usdEq: String(formatNumber(usdEq)) }) : "—"}
                </span>
              </div>
            );
          })}
          <div className="flex justify-between gap-8 max-w-sm border-t pt-2">
            <span className="font-medium flex items-center gap-1">
              <DollarSign className="h-4 w-4" />
              {t("factory-suppliers.estimatedGrandTotal")}
            </span>
            <span className="font-mono font-bold" data-testid="text-estimated-usd-total">
              {formatNumber(estimatedUsdTotal)} USD
            </span>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function UsdEstimateHeader() {
  const { t } = useModuleTranslation(factorySuppliersCatalog);
  return (
    <CardHeader>
      <CardTitle className="flex items-center gap-2">
        <TrendingUp className="h-5 w-5" />
        {t("factory-suppliers.estimatedUsdOutstanding")}
        <Badge variant="outline" className="ms-1">
          {t("factory-suppliers.adminOnly")}
        </Badge>
      </CardTitle>
    </CardHeader>
  );
}
