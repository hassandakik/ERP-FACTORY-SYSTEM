import { useState } from "react";
import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ErpListTable } from "@/erp-core/ErpListTable";

type Row = {
  voucherType: "Sales" | "Stock Transfer" | "StockTransfer" | "Transfer";
  voucherDate: string;
  totalAmount: string;
  currency: string | null;
  nativeZmwTotal: string | null;
  locationId: number;
  locationName: string | null;
  createdAt: string;
};
type Saved = { key: string; startDate: string; endDate: string; locationId: number; rows: Row[]; cachedAt: number };
const day = /^\d{4}-\d{2}-\d{2}$/;
const finiteText = (value: unknown) =>
  typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value));
function parseSaved(read: SavedStockQueryRead, now: number): Saved | null {
  if (
    read.page !== "/pos-daybook" ||
    read.expiresAt <= now ||
    read.cachedAt > now ||
    !Array.isArray(read.variants) ||
    read.variants.length
  )
    return null;
  try {
    const url = new URL(read.label, "https://offline.invalid");
    const matchesUrlOriginHttpsOffline = () => url.origin !== "https://offline.invalid" ||
      url.pathname !== "/api/vouchers" ||
      url.hash ||
      [...url.searchParams.keys()].some((key) => !["startDate", "endDate", "locationId"].includes(key)) ||
      url.searchParams.getAll("startDate").length !== 1 ||
      url.searchParams.getAll("endDate").length !== 1 ||
      url.searchParams.getAll("locationId").length !== 1;
    if (matchesUrlOriginHttpsOffline())
      return null;
    const startDate = url.searchParams.get("startDate") ?? "";
    const endDate = url.searchParams.get("endDate") ?? "";
    const locationId = Number(url.searchParams.get("locationId"));
    const matchesDayStartEndSafe = () => !day.test(startDate) || !day.test(endDate) || startDate > endDate || !Number.isSafeInteger(locationId) || locationId <= 0;
    if (matchesDayStartEndSafe()) return null;
    const body = JSON.parse(read.body) as unknown;
    if (
      !Array.isArray(body) ||
      body.length > 100_000 ||
      !body.every((value) => {
        if (!value || typeof value !== "object" || Array.isArray(value)) return false;
        const row = value as Record<string, unknown>;
        const resolveSalesStockTransferIncludes = () => ["Sales", "Stock Transfer", "StockTransfer", "Transfer"].includes(String(row.voucherType)) &&
        typeof row.voucherDate === "string" &&
        day.test(row.voucherDate) &&
        row.voucherDate >= startDate &&
        row.voucherDate <= endDate &&
        row.optional === false &&
        finiteText(row.totalAmount);
        return (
          resolveSalesStockTransferIncludes() &&
          (row.currency === null || typeof row.currency === "string") &&
          (row.nativeZmwTotal === null || row.nativeZmwTotal === undefined || finiteText(row.nativeZmwTotal)) &&
          row.locationId === locationId &&
          (row.locationName === null || row.locationName === undefined || typeof row.locationName === "string") &&
          typeof row.createdAt === "string" &&
          Number.isFinite(new Date(row.createdAt).getTime())
        );
      })
    )
      return null;
    return { key: `${startDate}:${endDate}:${locationId}`, startDate, endDate, locationId, rows: body as Row[], cachedAt: read.cachedAt };
  } catch {
    return null;
  }
}

const amount = (value: string) =>
  Number(value).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function OfflinePOSDaybook({
  companyId,
  reads,
  now,
  requestedDate,
}: {
  companyId: number;
  reads: readonly SavedStockQueryRead[];
  now: number;
  requestedDate?: string | null;
}) {
  const available = reads
    .map((read) => parseSaved(read, now))
    .filter((value): value is Saved => value !== null)
    .filter((value) => !requestedDate || (value.startDate === requestedDate && value.endDate === requestedDate))
    .sort((a, b) => b.cachedAt - a.cachedAt);
  const unique = new Map<string, Saved>();
  for (const saved of available) if (!unique.has(saved.key)) unique.set(saved.key, saved);
  const [key, setKey] = useState(() => available[0]?.key ?? "");
  const saved = unique.get(key);
  return (
    <section className="space-y-4 sm:p-4 md:p-6" aria-labelledby="offline-pos-daybook-heading">
      <h2 id="offline-pos-daybook-heading" className="text-xl font-semibold">
        POS Daybook
      </h2>
      <p className="text-sm text-muted-foreground">
        Saved posted sales and transfers for one exact authorized date window. Receipt numbers, descriptions, customers,
        item details, costs, profits, printing, messaging, drilldowns, and edits require a connection.
      </p>
      {requestedDate && <p>Requested date: {requestedDate}</p>}
      {unique.size > 0 && (
        <label className="space-y-1 block">
          <span>Saved period</span>
          <select
            className="w-full border rounded p-2 bg-background"
            value={key}
            onChange={(event) => setKey(event.target.value)}
          >
            {[...unique.values()].map((item) => (
              <option value={item.key} key={item.key}>
                {item.startDate} to {item.endDate} · Location {item.locationId} · {new Date(item.cachedAt).toLocaleString()}
              </option>
            ))}
          </select>
        </label>
      )}
      {!saved ? (
        <p role="status">A complete POS Daybook period wasn’t saved for offline use.</p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            Saved at {new Date(saved.cachedAt).toLocaleString()}. This is one complete server-scoped response; date
            windows, locations, or snapshots are never combined.
          </p>
          <p>{saved.rows.length} posted transactions</p>
          <ErpListTable companyId={companyId} pageKey="offline-pos-daybook" scrollLabel="Saved POS daybook">
            <TableHeader>
              <TableRow>
                <TableHead>Date / time</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Location</TableHead>
                <TableHead>Amount</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {saved.rows.map((row, index) => (
                <TableRow key={`${row.createdAt}:${row.locationId}:${index}`}>
                  <TableCell>{new Date(row.createdAt).toLocaleString()}</TableCell>
                  <TableCell>{row.voucherType === "Sales" ? "Sale" : "Transfer"}</TableCell>
                  <TableCell>{row.locationName || `Location ${row.locationId}`}</TableCell>
                  <TableCell>
                    {row.voucherType === "Sales"
                      ? row.currency === "ZMW" && row.nativeZmwTotal
                        ? `${amount(row.nativeZmwTotal)} ZMW`
                        : `${amount(row.totalAmount)} ${row.currency || "USD"}`
                      : "—"}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </ErpListTable>
        </>
      )}
    </section>
  );
}
