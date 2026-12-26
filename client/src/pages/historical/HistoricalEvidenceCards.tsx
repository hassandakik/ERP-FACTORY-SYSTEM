import { ErrorText } from "@/components/error-help/ErrorText";
/** What the records can and cannot prove about a past date. */
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { HistoricalAccountingSection } from "./useHistoricalAccountingState";
import { prettify } from "./HistoricalAccountingHeader";
import type { HistoricalState, SelectedReport } from "./useHistoricalAccountingState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { historicalCatalog } from "@/i18n/catalog/historical";

export function PostingChronologyCard({
  selected,
  setShowRetired,
  showRetired,
  vouchers,
}: Pick<HistoricalState, "setShowRetired" | "showRetired" | "vouchers"> & SelectedReport) {
  const { t, tNode } = useModuleTranslation(historicalCatalog);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("historical.vouchersWhoseRecordedLifecycle")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-muted-foreground">{t("historical.businessPostingDateAnd")}</p>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {Object.entries(selected.postingEvidence.totals).map(([k, v]) => (
            <div key={k}>
              <p className="text-xs text-muted-foreground">{prettify(k)}</p>
              <p className="font-semibold tabular-nums">{v}</p>
            </div>
          ))}
        </div>
        <label className="flex gap-2 text-sm items-center">
          <input type="checkbox" checked={showRetired} onChange={(e) => setShowRetired(e.target.checked)} />{" "}
          {t("historical.includeRetiredSourceDocuments")}
        </label>
        {selected.postingEvidence.truncated && (
          <p className="text-xs text-destructive">
            {tNode("historical.atMostDocumentsShown", { sampleLimit: selected.postingEvidence.sampleLimit })}
          </p>
        )}
        <HistoricalAccountingSection vouchers={vouchers} />
      </CardContent>
    </Card>
  );
}

export function ReplayedStockCard({ asOf, stock }: Pick<HistoricalState, "asOf" | "stock">) {
  const { t } = useModuleTranslation(historicalCatalog);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("historical.replayedErpStockCost")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {!asOf && <p className="text-sm text-muted-foreground">{t("historical.selectAnExplicitAs")}</p>}
        {asOf && stock.isFetching && <p className="text-sm">{t("historical.loadingErpStockReplay")}</p>}
        {stock.isError && <ErrorText className="text-sm text-destructive">{(stock.error as Error).message}</ErrorText>}
        {stock.data && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <p className="text-xs text-muted-foreground">{t("historical.erpStockAtCost")}</p>
                <p className="text-lg font-semibold">{stock.data.report.total}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">{t("historical.erpSubledgerSignedValue")}</p>
                <p className="text-lg font-semibold">{stock.data.report.subLedgerTotal}</p>
              </div>
            </div>
            {stock.data.caveats.map((x, i) => (
              <p key={i} className="text-sm text-muted-foreground">
                {x}
              </p>
            ))}
          </>
        )}
        <p className="text-sm font-medium">{t("historical.factoryRawWipFinished")}</p>
      </CardContent>
    </Card>
  );
}

export function EvidenceLimitationsCard({ links, selected }: Pick<HistoricalState, "links"> & SelectedReport) {
  const { t } = useModuleTranslation(historicalCatalog);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("historical.historicalEvidenceLimitations")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm font-semibold">{t("historical.knowledgeAtDateReconstruction")}</p>
        {selected.reliability.warnings.map((s, i) => (
          <p key={i} className="text-sm">
            {s}
          </p>
        ))}
        <div className="space-y-1">
          {Object.entries(selected.sourceAvailability).map(([name, state]) => (
            <div key={name} className="flex flex-wrap gap-2 justify-between border-b py-1 text-sm">
              <span className="font-medium">{prettify(name)}</span>
              <span className="text-muted-foreground">{prettify(state)}</span>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          {links.map(([title, href]) => (
            <a key={title} className="underline text-sm" href={href}>
              {title}
            </a>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
