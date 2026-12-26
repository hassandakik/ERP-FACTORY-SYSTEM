import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
// Extracted from ./HistoricalAccounting.tsx
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import type { Workpaper } from "@/pages/historical/useHistoricalAccountingStateTypes";
import { prettify } from "./HistoricalAccountingHeader";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { historicalCatalog } from "@/i18n/catalog/historical";

export function HistoricalReconciliationEvidenceCard({ selected }: { selected: Workpaper }) {
  const { t, tNode } = useModuleTranslation(historicalCatalog);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("historical.reconciliationAndFxEvidence")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-muted-foreground">{t("historical.matchingStatementImportsAnd")}</p>
        <div className="overflow-x-auto">
          <MobileCardsTable className="w-full text-sm">
            <thead>
              <tr className="border-b text-start">
                <th className="p-2">{uiLabel("source")}</th>
                <th className="p-2 text-end">{uiLabel("count")}</th>
                <th className="p-2 text-end">{t("historical.recordedAfterward")}</th>
                <th className="p-2 text-end">{t("historical.currentlyVoided")}</th>
                <th className="p-2 text-end">{t("historical.voidedAfterward")}</th>
              </tr>
            </thead>
            <tbody>
              {selected.reconciliationEvidence.items.map((r) => (
                <tr key={r.source} className="border-b">
                  <td className="p-2">{prettify(r.source)}</td>
                  {[r.total, r.recordedAfterAsOf, r.voidedCurrently, r.voidedAfterAsOf].map((v, i) => (
                    <td key={i} className="p-2 text-end tabular-nums">
                      {v}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </MobileCardsTable>
        </div>
        <p className="text-sm">
          {tNode("historical.historicalCurrencyReadiness", {
            value: selected.historicalFx.legacyCompatibilityMode
              ? t("historical.legacyCompatibilityModeHistori")
              : selected.historicalFx.ready
                ? t("historical.historicalBaseFieldCompletenes")
                : t("historical.unresolvedHistoricalNonUsd"),
          })}
        </p>
        <p className="text-xs text-muted-foreground">{selected.historicalFx.note}</p>
      </CardContent>
    </Card>
  );
}
