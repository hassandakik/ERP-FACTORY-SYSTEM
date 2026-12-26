// Extracted from ./TransferContainerCards.tsx
import { FileCheck, X, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { StockTransferDraft, VerifyContainerDraft, DataQueryResult } from "./chatWidgetTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { chatCatalog, chatText } from "@/i18n/catalog/chat";

type OtwDetail = NonNullable<StockTransferDraft["items"][number]["otwDetails"]>[number];
// ── Compact OTW (on-the-way) line for the AI stock transfer confirmation card ──
// Examples: "OTW: 12 for Kolwezi in MSKU1234567, ETA 2026-07-20" / "OTW: 30 across 3 containers" / "OTW: none"
export function formatOtwLine(
  otwQty: number | null | undefined,
  details: OtwDetail[] | undefined,
  summary?: string
): string {
  if (!details || details.length === 0) {
    const resolveOtwQtyNone = () => (otwQty === null || otwQty === undefined || otwQty === 0 ? "none" : otwQty);
    return `OTW: ${resolveOtwQtyNone()}`;
  }
  const counted = details.filter((d) => d.matchType !== "other");
  if (counted.length === 1) {
    const d = counted[0];
    const resolveMatchUnknownShop = () => (d.matchType === "unknown" ? ", shop unknown" : "");
    const shopText = d.matchType === "direct" && d.shopName ? ` for ${d.shopName}` : resolveMatchUnknownShop();
    const etaText = d.eta
      ? chatText("chat.eta", { eta: d.eta })
      : d.trackingStatus
        ? `, ${d.trackingStatus}`
        : ", ETA unavailable";
    return `OTW: ${d.quantity}${shopText} in ${d.containerNumber}${etaText}`;
  }
  if (counted.length > 1) {
    const total = counted.reduce((s, d) => s + d.quantity, 0);
    return chatText("chat.otwAcrossContainers", { total, count: String(counted.length) });
  }
  // Only "other-shop" containers exist — none counted for this destination.
  return summary || chatText("chat.otwExistsButAssigned");
}
// ── Verify Container Card ─────────────────────────────────────────────
export function VerifyContainerCard({ draft, onDismiss }: { draft: VerifyContainerDraft; onDismiss: () => void }) {
  const { t, tNode } = useModuleTranslation(chatCatalog);
  const downloadUrl = (proformaId: number) =>
    `/api/suppliers/${draft.supplierId}/containers/${draft.containerId}/verification-export.xlsx?proformaId=${proformaId}`;

  return (
    <div
      className="mt-2 rounded-md border border-blue-500/30 bg-blue-500/5 overflow-hidden"
      data-testid="verify-container-card"
    >
      <div className="px-3 py-2 bg-blue-500/10 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <FileCheck className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" />
          <span className="text-sm font-semibold text-blue-700 dark:text-blue-400">
            {tNode("chat.containerVerification", { containerNumber: draft.containerNumber })}
          </span>
        </div>
        <Button
          aria-label={t("chat.dismiss")}
          variant="ghost"
          size="icon"
          className="h-5 w-5"
          onClick={onDismiss}
          data-testid="button-dismiss-verify-container"
        >
          <X className="h-3 w-3" />
        </Button>
      </div>
      <div className="px-3 py-3">
        {draft.supplierName && (
          <p className="text-xs text-muted-foreground mb-2">
            {tNode("chat.supplierLabel", { supplierName: draft.supplierName })}
          </p>
        )}
        {draft.proformas.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("chat.noProformasFound")}</p>
        ) : draft.proformas.length === 1 ? (
          <div>
            <p className="text-xs text-muted-foreground mb-2">
              {tNode("chat.proforma", {
                reference: <span className="font-medium text-foreground">{draft.proformas[0].reference}</span>,
              })}
            </p>
            <a href={downloadUrl(draft.proformas[0].id)} target="_blank" rel="noreferrer">
              <Button size="sm" className="w-full h-7 text-xs" data-testid="button-download-verify-excel">
                <Download className="h-3 w-3 me-1.5" />
                {t("chat.downloadVerification")}
              </Button>
            </a>
          </div>
        ) : (
          <div>
            <p className="text-xs text-muted-foreground mb-2">{t("chat.selectProforma")}</p>
            <div className="space-y-1">
              {draft.proformas.map((p) => (
                <a key={p.id} href={downloadUrl(p.id)} target="_blank" rel="noreferrer" className="block">
                  <Button
                    variant="outline"
                    size="sm"
                    className="w-full h-7 text-xs justify-start"
                    data-testid={`button-verify-proforma-${p.id}`}
                  >
                    <Download className="h-3 w-3 me-1.5 shrink-0" />
                    {p.reference}
                  </Button>
                </a>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Phase 1: Data Query Result Card ──────────────────────────────────
export function DataQueryResultCard({ result, onDismiss }: { result: DataQueryResult; onDismiss: () => void }) {
  const { t } = useModuleTranslation(chatCatalog);
  const highlightClass = (h?: string) => {
    if (h === "positive") return "text-success-soft-foreground";
    if (h === "negative") return "text-destructive-soft-foreground";
    if (h === "muted") return "text-muted-foreground";
    return "";
  };

  return (
    <div
      className="mt-2 rounded-md border border-border bg-muted/20 overflow-hidden"
      data-testid="data-query-result-card"
    >
      <div className="px-3 py-2 bg-muted/30 flex items-start justify-between gap-2 flex-wrap">
        <div className="min-w-0">
          <p className="text-sm font-semibold leading-tight">{result.title}</p>
          {result.subtitle && <p className="text-xs text-muted-foreground mt-0.5">{result.subtitle}</p>}
        </div>
        <DismissButton onDismiss={onDismiss} />
      </div>
      <div className="px-3 py-3 space-y-3">
        {result.summary && <p className="text-sm text-muted-foreground">{result.summary}</p>}
        {result.noData && !result.summary && (
          <p className="text-sm text-muted-foreground">{t("chat.noDataFoundPeriod")}</p>
        )}
        {result.stats && result.stats.length > 0 && (
          <div className="grid grid-cols-2 gap-2">
            {result.stats.map((stat, i, stats) => (
              <div
                key={i}
                className={`rounded-md p-2 bg-background/60 border border-border/50 ${i === stats.length - 1 && stats.length % 2 !== 0 ? "col-span-2" : ""}`}
              >
                <p className="text-xs text-muted-foreground leading-tight">{stat.label}</p>
                <p className={`text-sm font-semibold mt-0.5 ${highlightClass(stat.highlight)}`}>{stat.value}</p>
                {stat.subtext && <p className="text-xs text-muted-foreground mt-0.5">{stat.subtext}</p>}
              </div>
            ))}
          </div>
        )}
        {result.table && result.table.rows.length > 0 && (
          <div className="overflow-auto max-h-52 rounded-md border border-border/50">
            <table className="w-full text-xs min-w-max">
              <thead>
                <tr className="bg-muted/40 border-b border-border">
                  {result.table.headers.map((h, i) => (
                    <th key={i} className="text-start py-1.5 px-2 font-medium text-muted-foreground whitespace-nowrap">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {result.table.rows.map((row, i) => (
                  <tr key={i} className="border-b border-border/40 last:border-0 hover-elevate">
                    {row.map((cell, j) => (
                      <td key={j} className="py-1.5 px-2 whitespace-nowrap">
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {result.table && result.table.rows.length === 0 && !result.noData && !result.summary && (
          <p className="text-sm text-muted-foreground">{t("chat.noRecordsFound")}</p>
        )}
      </div>
    </div>
  );
}

function DismissButton({ onDismiss }: { onDismiss: () => void }) {
  const { t } = useModuleTranslation(chatCatalog);
  return (
    <Button
      aria-label={t("chat.dismiss")}
      variant="ghost"
      size="icon"
      className="h-5 w-5 shrink-0"
      onClick={onDismiss}
      data-testid="button-dismiss-data-query"
    >
      <X className="h-3 w-3" />
    </Button>
  );
}
