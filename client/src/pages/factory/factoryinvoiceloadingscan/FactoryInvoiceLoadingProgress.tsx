// Extracted from ./FactoryInvoiceLoadingScan.tsx
import { Card, CardContent } from "@/components/ui/card";
import type { LoadingSummaryResponse } from "@/pages/factory/factoryinvoiceloadingscan/types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog } from "@/i18n/catalog/factory-loading";

export function FactoryInvoiceLoadingProgress({ summary }: { summary: LoadingSummaryResponse }) {
  const { t, tNode } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <div className="grid grid-cols-2 gap-3">
      <Card>
        <CardContent className="pt-5 pb-4 text-center">
          <p className="text-xs text-muted-foreground uppercase tracking-wide mb-1">{t("factory-loading.scanned")}</p>
          <p className="text-5xl font-bold text-success-soft-foreground leading-none" data-testid="text-loaded-bales">
            {summary.totals.alreadyLoaded}
          </p>
          <p className="text-xs text-muted-foreground mt-1">
            {tNode("factory-loading.ofBales", { invoiceBales: summary.totals.invoiceBales })}
          </p>
        </CardContent>
      </Card>
      <Card>
        <CardContent className="pt-5 pb-4 text-center">
          <p className="text-xs text-muted-foreground uppercase tracking-wide mb-1">{t("factory-loading.remaining")}</p>
          <p
            className={`text-5xl font-bold leading-none ${
              summary.totals.remaining === 0 ? "text-success-soft-foreground" : "text-warning-soft-foreground"
            }`}
            data-testid="text-remaining-bales"
          >
            {summary.totals.remaining}
          </p>
          <p className="text-xs text-muted-foreground mt-1">
            {tNode("factory-loading.sessions", { count: summary.sessions.length })}
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
