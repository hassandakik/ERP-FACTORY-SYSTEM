import { useState } from "react";
import { DaybookHeader, DaybookPage } from "@/components/daybook/DaybookFrame";
import { Badge } from "@/components/ui/badge";
import { OfflineSavedPagePicker } from "@/components/OfflineSavedPagePicker";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ErpListTable } from "@/erp-core/ErpListTable";
import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";
import { parseSavedDaybook } from "./savedDaybook";
import { formatDateTime } from "@/lib/format";

export function OfflineDaybook({
  companyId,
  reads,
  now,
}: {
  companyId: number;
  reads: readonly SavedStockQueryRead[];
  now: number;
}) {
  const available = reads
    .map((row) => parseSavedDaybook(row, now))
    .filter((row) => row !== null)
    .sort((a, b) => b.cachedAt - a.cachedAt);
  const options = new Map<string, (typeof available)[number]>();
  for (const row of available) if (!options.has(row.key)) options.set(row.key, row);
  // Only the first render may pick the newest saved range. A selected range
  // that expires must not be replaced with a different period.
  const [view, setView] = useState(() => ({ key: available[0]?.key ?? "", page: 1 }));
  const key = view.key;
  const metadata = key ? options.get(key) : undefined;
  const current = available.find((item) => item.key === key && item.page === view.page);
  const savedPages = available.filter((item) => item.key === key);
  const coherentRevision =
    current?.revision &&
    savedPages.length === Math.max(1, current.totalPages) &&
    savedPages.every(
      (item) =>
        item.revision === current.revision && item.total === current.total && item.totalPages === current.totalPages
    )
      ? current.revision
      : null;

  return (
    <DaybookPage className="sm:p-4 md:p-6" data-testid="offline-daybook">
      <DaybookHeader title="Daybook" showBackButton={false} meta="Saved records · read only" />
      <p className="text-sm text-muted-foreground">Amounts, balances, and voucher details require a connection.</p>
      {options.size > 0 && (
        <label>
          <span className="me-2">Saved date range</span>
          <select
            className="rounded border bg-background p-2"
            value={key ?? ""}
            onChange={(e) => setView({ key: e.target.value, page: 1 })}
          >
            {key && !metadata && <option value={key}>Selected range unavailable</option>}
            {Array.from(options.values()).map((item) => (
              <option key={item.key} value={item.key}>
                {item.startDate} to {item.endDate} · {item.sort === "asc" ? "oldest" : "newest"} first · {item.pageSize}{" "}
                per page{item.hidden ? " · historical transfers hidden" : ""}
              </option>
            ))}
          </select>
        </label>
      )}
      {!current ? (
        <p role="status">
          Daybook page {view.page} wasn’t saved for this company and date range. Reconnect to open it.
        </p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">Saved at {formatDateTime(current.cachedAt)}</p>
          {current.rows.length === 0 ? (
            <p>No records in this saved result.</p>
          ) : (
            <ErpListTable
              companyId={companyId}
              pageKey="daybook"
              showDensityControl={false}
              scrollLabel="Saved Daybook entries"
            >
              <TableHeader>
                <TableRow>
                  {["Date", "Type", "Reference", "Description", "Status"].map((column) => (
                    <TableHead key={column}>{column}</TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {current.rows.map((row, index) => (
                  <TableRow key={index}>
                    <TableCell>{row.date}</TableCell>
                    <TableCell>
                      <Badge variant="outline">{row.type}</Badge>
                    </TableCell>
                    <TableCell>{row.reference}</TableCell>
                    <TableCell>{row.description}</TableCell>
                    <TableCell>{row.status}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </ErpListTable>
          )}
        </>
      )}
      <OfflineSavedPagePicker
        page={view.page}
        pages={savedPages}
        coherentRevision={coherentRevision}
        onPageChange={(page) => setView({ key, page })}
      />
    </DaybookPage>
  );
}
