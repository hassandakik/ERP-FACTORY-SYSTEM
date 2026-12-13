import { EmptyState } from "@/components/ui/page-state";
import { ViewUsd } from "@/components/ViewUsd";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { formatNumber } from "@/lib/formatNumber";
import { apiNumber, type MixBatchSource } from "./types";
import { useUsdReportProjection } from "@/hooks/use-usd-report-projection";

function MixBatchSourceRow({ src, sourcesTotalKg }: { src: MixBatchSource; sourcesTotalKg: number }) {
  const srcKg = apiNumber(src.weightKg);
  const srcCpk = apiNumber(src.costPerKg);
  const srcTotal = apiNumber(src.totalCost);
  const pct = sourcesTotalKg > 0 ? (srcKg / sourcesTotalKg) * 100 : 0;

  let sourceLabel: string;
  let sourceSubLabel = "";
  if (src.sourceType === "batch" && src.sourceBatchCode) {
    sourceLabel = src.sourceBatchCode;
    sourceSubLabel = "Carry-forward batch";
  } else if (src.supplierName) {
    sourceLabel = src.supplierName;
    sourceSubLabel = src.containerNumber ? `Container: ${src.containerNumber}` : "";
  } else if (src.containerNumber) {
    sourceLabel = src.containerNumber;
  } else {
    sourceLabel = `Source #${src.id}`;
  }

  return (
    <tr className="border-b last:border-0">
      <td className="px-3 py-2.5">
        <p className="font-medium">{sourceLabel}</p>
        {sourceSubLabel && <p className="text-xs text-muted-foreground mt-0.5">{sourceSubLabel}</p>}
        <p className="text-xs text-muted-foreground mt-0.5">{pct.toFixed(1)}% of batch</p>
      </td>
      <td className="px-3 py-2.5 text-end font-mono">{formatNumber(srcKg)} kg</td>
      <td className="px-3 py-2.5 text-end font-mono text-muted-foreground">
        <ViewUsd value={srcCpk} precision={[0, 2]} />
      </td>
      <td className="px-3 py-2.5 text-end font-mono font-medium">
        <ViewUsd value={srcTotal} precision={[0, 2]} />
      </td>
    </tr>
  );
}

export function MixBatchSourcesTable({ mixBatchSources }: { mixBatchSources: MixBatchSource[] }) {
  const sourcesTotalKg = mixBatchSources.reduce((sum, src) => sum + apiNumber(src.weightKg), 0);
  // The amounts below follow the viewing currency, so the header names it.
  const { currencyCode } = useUsdReportProjection();
  return (
    <div>
      <p className="text-xs text-muted-foreground uppercase tracking-wide mb-2">
        Mixed From ({mixBatchSources.length} source{mixBatchSources.length !== 1 ? "s" : ""}
        {sourcesTotalKg > 0 ? ` · ${formatNumber(sourcesTotalKg)} kg total` : ""})
      </p>
      {mixBatchSources.length === 0 ? (
        <EmptyState title="No source records found" className="min-h-0 py-4 sm:py-4" />
      ) : (
        <div className="rounded-md border overflow-x-auto">
          <MobileCardsTable className="w-full text-sm">
            <thead>
              <tr className="bg-muted/40 border-b">
                <th className="text-start px-3 py-2 text-xs font-medium text-muted-foreground uppercase tracking-wide">
                  Source
                </th>
                <th className="text-end px-3 py-2 text-xs font-medium text-muted-foreground uppercase tracking-wide">
                  Weight
                </th>
                <th className="text-end px-3 py-2 text-xs font-medium text-muted-foreground uppercase tracking-wide">
                  Cost / kg ({currencyCode})
                </th>
                <th className="text-end px-3 py-2 text-xs font-medium text-muted-foreground uppercase tracking-wide">
                  Total
                </th>
              </tr>
            </thead>
            <tbody>
              {mixBatchSources.map((src, i) => (
                <MixBatchSourceRow key={src.id ?? i} src={src} sourcesTotalKg={sourcesTotalKg} />
              ))}
            </tbody>
            {mixBatchSources.length > 1 && (
              <tfoot>
                <tr className="bg-muted/30 border-t">
                  <td className="px-3 py-2 text-xs font-medium text-muted-foreground">Total</td>
                  <td className="px-3 py-2 text-end font-mono font-medium">{formatNumber(sourcesTotalKg)} kg</td>
                  <td />
                  <td className="px-3 py-2 text-end font-mono font-medium">
                    <ViewUsd
                      value={mixBatchSources.reduce((s: number, src) => s + apiNumber(src.totalCost), 0)}
                      precision={[0, 2]}
                    />
                  </td>
                </tr>
              </tfoot>
            )}
          </MobileCardsTable>
        </div>
      )}
    </div>
  );
}
