import { isCurrentDefaultRead } from "@/lib/offline/offlineSnapshotFields";
import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";
import { ErpListTable } from "@/erp-core/ErpListTable";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { API } from "@/lib/api/endpoints";
import { formatDateTime } from "@/lib/format";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { savedReportCatalog } from "@/i18n/catalog/saved-report";
import { offlineWorkspaceCatalog } from "@/i18n/catalog/offline-workspace";

type Row = {
  companyId: number;
  code: string;
  name: string;
  stockGroupName: string | null;
  importedQty: number;
  soldQty: number;
  revenue: number;
  profit: number;
  marginPct: number;
  marketStatus: string;
};
type Capture = { cachedAt: number; filters: string; rows: Row[] };
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

function parse(read: SavedStockQueryRead, companyId: number, now: number): Capture | null {
  try {
    if (!isCurrentDefaultRead(read, now) || !read.page?.startsWith("/item-market-analysis")) return null;
    const url = new URL(read.label, "https://offline.invalid");
    if (
      url.origin !== "https://offline.invalid" ||
      url.pathname !== API.reports.itemMarketAnalysis.path ||
      url.hash ||
      url.searchParams.getAll("companyIds").length !== 1 ||
      url.searchParams.get("companyIds") !== String(companyId)
    )
      return null;
    const allowed = new Set(["startDate", "endDate", "search", "stockGroupNames", "companyIds"]);
    if ([...url.searchParams.keys()].some((key) => !allowed.has(key))) return null;
    const value = JSON.parse(read.body) as Record<string, unknown>;
    if (
      !value ||
      !Array.isArray(value.rows) ||
      value.rows.length > 100_000 ||
      !Array.isArray(value.companySummaries) ||
      !value.rows.every((raw) => {
        const row = raw as Record<string, unknown>;
        return (
          row.companyId === companyId &&
          typeof row.code === "string" &&
          typeof row.name === "string" &&
          (row.stockGroupName === null || typeof row.stockGroupName === "string") &&
          ["importedQty", "soldQty", "revenue", "profit", "marginPct"].every((key) => finite(row[key])) &&
          typeof row.marketStatus === "string"
        );
      }) ||
      !value.companySummaries.every((raw) => (raw as Record<string, unknown>).companyId === companyId)
    )
      return null;
    const filters = `${url.searchParams.get("startDate") || "beginning"} to ${url.searchParams.get("endDate") || "present"}${url.searchParams.get("stockGroupNames") ? ` · groups ${url.searchParams.get("stockGroupNames")}` : ""}${url.searchParams.get("search") ? ` · search ${url.searchParams.get("search")}` : ""}`;
    return { cachedAt: read.cachedAt, filters, rows: value.rows as Row[] };
  } catch {
    return null;
  }
}

export function OfflineItemMarketAnalysis({
  companyId,
  reads,
  now,
}: {
  companyId: number;
  reads: readonly SavedStockQueryRead[];
  now: number;
}) {
  const { t: mt } = useModuleTranslation(offlineWorkspaceCatalog);
  const { t, tNode } = useModuleTranslation(savedReportCatalog);

  const captures = reads
    .map((read) => parse(read, companyId, now))
    .filter((value): value is Capture => value !== null)
    .sort((a, b) => b.cachedAt - a.cachedAt);
  return (
    <section className="space-y-4 sm:p-4 md:p-6" aria-labelledby="offline-item-market-heading">
      <h2 id="offline-item-market-heading" className="text-xl font-semibold">
        {t("saved.market.itemMarketAnalysis")}
      </h2>
      <p className="text-sm text-muted-foreground">{t("saved.market.companyScope")}</p>
      {!captures.length ? (
        <p role="status">{t("saved.market.unavailable")}</p>
      ) : (
        captures.map((capture) => (
          <section className="space-y-2" key={capture.cachedAt}>
            <h3 className="font-medium">{capture.filters}</h3>
            <p className="text-sm text-muted-foreground">
              {tNode("saved.market.savedScope", {
                cachedAt: formatDateTime(capture.cachedAt),
              })}
            </p>
            <ErpListTable
              companyId={companyId}
              pageKey={`offline-item-market-${capture.cachedAt}`}
              scrollLabel={mt("offline-workspace.savedItemMarketAnalysis")}
            >
              <TableHeader>
                <TableRow>
                  <TableHead>{t("saved.market.item")}</TableHead>
                  <TableHead>{t("saved.market.group")}</TableHead>
                  <TableHead>{t("saved.market.imported")}</TableHead>
                  <TableHead>{t("saved.market.sold")}</TableHead>
                  <TableHead>{t("saved.market.revenue")}</TableHead>
                  <TableHead>{t("saved.market.profit")}</TableHead>
                  <TableHead>{t("saved.market.margin")}</TableHead>
                  <TableHead>{t("saved.market.status")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {capture.rows.map((row) => (
                  <TableRow key={row.code}>
                    <TableCell>
                      {row.name} ({row.code})
                    </TableCell>
                    <TableCell>{row.stockGroupName ?? "—"}</TableCell>
                    <TableCell>{row.importedQty}</TableCell>
                    <TableCell>{row.soldQty}</TableCell>
                    <TableCell>{row.revenue.toFixed(2)}</TableCell>
                    <TableCell>{row.profit.toFixed(2)}</TableCell>
                    <TableCell>{row.marginPct.toFixed(2)}%</TableCell>
                    <TableCell>{row.marketStatus}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </ErpListTable>
          </section>
        ))
      )}
    </section>
  );
}
