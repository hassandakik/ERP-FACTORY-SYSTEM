import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
// Extracted from ./HistoricalAccounting.tsx
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import type { Workpaper } from "@/pages/historical/useHistoricalAccountingStateTypes";
import { prettify } from "./HistoricalAccountingHeader";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";

export function HistoricalReconciliationEvidenceCard({ selected }: { selected: Workpaper }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Reconciliation and FX evidence</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-muted-foreground">
          Matching, statement imports and FX recognition are operational events, not extra vouchers. Their recorded
          timestamps need not equal the source accounting business date.
        </p>
        <div className="overflow-x-auto">
          <MobileCardsTable className="w-full text-sm">
            <thead>
              <tr className="border-b text-start">
                <th className="p-2">{uiLabel("source")}</th>
                <th className="p-2 text-end">{uiLabel("count")}</th>
                <th className="p-2 text-end">Recorded afterward</th>
                <th className="p-2 text-end">Currently voided</th>
                <th className="p-2 text-end">Voided afterward</th>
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
          Historical currency readiness:{" "}
          {selected.historicalFx.legacyCompatibilityMode
            ? "Legacy compatibility mode — historical USD conversion unverified"
            : selected.historicalFx.ready
              ? "Historical base-field completeness passed (not certification)"
              : "Unresolved historical non-USD entries or openings detected"}
          .
        </p>
        <p className="text-xs text-muted-foreground">{selected.historicalFx.note}</p>
      </CardContent>
    </Card>
  );
}
