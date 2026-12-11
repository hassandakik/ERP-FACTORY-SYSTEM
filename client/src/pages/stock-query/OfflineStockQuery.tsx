import { useState } from "react";
import { ErpListPagination } from "@/erp-core/ErpListPagination";
import { StockQueryResults } from "./StockQueryResults";
import { parseSavedStockQuery, type SavedStockQueryRead } from "./savedStockQuery";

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
  const [page, setPage] = useState(1);
  const pages = reads
    .map((read) => parseSavedStockQuery(read, now))
    .filter((read) => read !== null && read.search === query && read.headerFilters === "" && read.pageSize === 100)
    .sort((a, b) => b.cachedAt - a.cachedAt);
  const current = pages.find((read) => read.page === page);
  const metadata = current ?? pages[0];

  return (
    <section className="flex flex-col gap-4 sm:p-4 md:p-6" aria-labelledby="offline-stock-query-heading">
      <h2 className="text-xl font-semibold" id="offline-stock-query-heading">
        Stock Query
      </h2>
      {query && <p>Saved search: {query}</p>}
      {!current ? (
        <p role="status">Stock Query page {page} was not saved for this company and search. Reconnect to open it.</p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">Saved at {new Date(current.cachedAt).toLocaleString()}</p>
          {current.items.length === 0 ? (
            <p>No items in this saved result.</p>
          ) : (
            <StockQueryResults items={current.items} companyId={companyId} />
          )}
        </>
      )}
      {metadata && (
        <ErpListPagination
          page={page}
          totalPages={metadata.totalPages}
          totalItems={metadata.total}
          pageSize={metadata.pageSize}
          onPageChange={setPage}
        />
      )}
    </section>
  );
}
