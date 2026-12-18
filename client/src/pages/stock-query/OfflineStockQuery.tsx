import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockDirectoryCatalog } from "@/i18n/catalog/stock-directory";
import { useState } from "react";
import { OfflineSavedPagePicker } from "@/components/OfflineSavedPagePicker";
import { StockQueryResults } from "./StockQueryResults";
import { parseSavedStockQuery, type SavedStockQueryRead } from "./savedStockQuery";
import { formatDateTime } from "@/lib/format";

type SavedStockQueryPage = NonNullable<ReturnType<typeof parseSavedStockQuery>>;

/** Read-only Stock Query at its ordinary URL, with no live session or data requests. */
export function OfflineStockQuery({
  companyId,
  reads,
  now,
  query,
}: {
  companyId: number;
  reads: readonly SavedStockQueryRead[];
  now: number;
  query: string;
}) {
  const { t } = useModuleTranslation(stockDirectoryCatalog);
  const [page, setPage] = useState(1);
  const pages = reads
    .map((read) => parseSavedStockQuery(read, now))
    .filter(
      (read): read is SavedStockQueryPage =>
        read !== null && read.search === query && read.headerFilters === "" && read.pageSize === 100
    )
    .sort((a, b) => b.cachedAt - a.cachedAt);
  const current = pages.find((read) => read.page === page);

  return (
    <section className="flex flex-col gap-4 sm:p-4 md:p-6" aria-labelledby="offline-stock-query-heading">
      <h2 className="text-xl font-semibold" id="offline-stock-query-heading">
        {t("stockDirectory.titleQuery")}
      </h2>
      {query && <p>{t("stockDirectory.savedSearch", { query })}</p>}
      {!current ? (
        <p role="status">{t("stockDirectory.queryMissing", { page })}</p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            {t("stockDirectory.savedAt", { date: formatDateTime(current.cachedAt) })}
          </p>
          {current.items.length === 0 ? (
            <p>{t("stockDirectory.noSavedItems")}</p>
          ) : (
            <StockQueryResults items={current.items} companyId={companyId} />
          )}
        </>
      )}
      <OfflineSavedPagePicker page={page} pages={pages} onPageChange={setPage} />
    </section>
  );
}
