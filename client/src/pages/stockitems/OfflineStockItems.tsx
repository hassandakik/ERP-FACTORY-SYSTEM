import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { OfflineSavedPagePicker } from "@/components/OfflineSavedPagePicker";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ErpListTable } from "@/erp-core/ErpListTable";
import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";
import { parseSavedStockItems } from "./savedStockItems";
import { formatDateTime } from "@/lib/format";

type SavedItems = NonNullable<ReturnType<typeof parseSavedStockItems>>["items"];

/** One saved page of stock items as a read-only table. */
function SavedItemsTable({ companyId, items }: { companyId: number; items: SavedItems }) {
  return (
    <ErpListTable companyId={companyId} pageKey="stock-items" scrollLabel="Saved stock items">
      <TableHeader>
        <TableRow>
          <TableHead>Code</TableHead>
          <TableHead>Name</TableHead>
          <TableHead>Unit</TableHead>
          <TableHead>Status</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.map((item) => (
          <TableRow key={item.id}>
            <TableCell className="font-mono">{item.code}</TableCell>
            <TableCell>{item.name}</TableCell>
            <TableCell>{item.uom}</TableCell>
            <TableCell>
              <Badge variant={item.active ? "default" : "secondary"}>{item.active ? "Active" : "Inactive"}</Badge>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </ErpListTable>
  );
}

export function OfflineStockItems({
  companyId,
  reads,
  now,
}: {
  companyId: number;
  reads: readonly SavedStockQueryRead[];
  now: number;
}) {
  const [page, setPage] = useState(1);
  const pages = reads
    .map((read) => parseSavedStockItems(read, now))
    .filter((read) => read !== null)
    .sort((a, b) => b.cachedAt - a.cachedAt);
  const selectedScope = pages[0]?.scopeKey;
  const scopedPages = pages.filter((read) => read.scopeKey === selectedScope);
  const current = scopedPages.find((read) => read.page === page);
  const first = scopedPages.find((read) => read.page === 1);
  const coherentRevision =
    first?.revision &&
    scopedPages.length === first.totalPages &&
    scopedPages.every(
      (item) => item.revision === first.revision && item.total === first.total && item.totalPages === first.totalPages
    )
      ? first.revision
      : null;

  return (
    <section className="flex flex-col gap-4 sm:p-4 md:p-6" aria-labelledby="offline-stock-items-heading">
      <div>
        <h2 className="text-xl font-semibold" id="offline-stock-items-heading">
          Stock Items
        </h2>
        <p className="text-sm text-muted-foreground">
          Saved directory · read only. Rates, edits, and item details require a connection.
        </p>
      </div>
      {!current ? (
        <p role="status">Stock Items page {page} wasn’t saved for this company. Reconnect to open it.</p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">Saved at {formatDateTime(current.cachedAt)}</p>
          <p className="text-sm text-muted-foreground">{current.scopeLabel}</p>
          {current.items.length === 0 ? (
            <p>No items in this saved result.</p>
          ) : (
            <SavedItemsTable companyId={companyId} items={current.items} />
          )}
        </>
      )}
      <OfflineSavedPagePicker
        page={page}
        pages={scopedPages}
        onPageChange={setPage}
        coherentRevision={coherentRevision}
      />
    </section>
  );
}
