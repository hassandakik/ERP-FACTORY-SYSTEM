import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";
type Voucher = { voucherType?: string; voucherDate?: string; optional?: boolean; totalAmount?: string | number; currency?: string; locationName?: string; createdAt?: string };
function parse(read: SavedStockQueryRead, now: number) {
  if (!["/daybook", "/pos-daybook"].includes(read.page) || read.expiresAt <= now || read.cachedAt > now || read.variants.length) return null;
  const url = new URL(read.label, "https://offline.invalid");
  if (url.pathname !== "/api/vouchers" || [...url.searchParams.keys()].some((key) => !["startDate", "endDate", "locationId"].includes(key))) return null;
  try { const rows = JSON.parse(read.body); return Array.isArray(rows) ? { rows: rows as Voucher[], label: url.search, cachedAt: read.cachedAt } : null; } catch { return null; }
}
function parsePreparedDaybook(read: SavedStockQueryRead, now: number) {
  if (read.page !== "/daybook" || read.expiresAt <= now || read.cachedAt > now || read.variants.length) return null;
  const url = new URL(read.label, "https://offline.invalid");
  if (url.pathname !== "/api/daybook" || url.searchParams.get("profile") !== "page") return null;
  try {
    const body = JSON.parse(read.body);
    if (
      typeof body.revision !== "string" ||
      !/^[a-f0-9]{64}$/.test(body.revision) ||
      !Number.isSafeInteger(body.page) ||
      !Number.isSafeInteger(body.totalPages) ||
      !Number.isSafeInteger(body.total) ||
      !Array.isArray(body.items)
    ) return null;
    const rows = body.items.flatMap((row: { _type?: unknown; data?: unknown }) =>
      row?._type === "voucher" && row.data && typeof row.data === "object" ? [row.data as Voucher] : []
    );
    return { revision: body.revision as string, page: body.page as number, totalPages: body.totalPages as number,
      total: body.total as number, rows, label: url.search, cachedAt: read.cachedAt };
  } catch { return null; }
}
export function OfflineVoucherList({ reads, now }: { reads: readonly SavedStockQueryRead[]; now: number }) {
  const legacy = reads.map((read) => parse(read, now)).filter((value): value is NonNullable<ReturnType<typeof parse>> => value !== null).sort((a,b) => b.cachedAt-a.cachedAt)[0];
  const prepared = reads.map((read) => parsePreparedDaybook(read, now)).filter((value): value is NonNullable<ReturnType<typeof parsePreparedDaybook>> => value !== null);
  const revisions = new Map<string, typeof prepared>();
  for (const page of prepared) revisions.set(page.revision, [...(revisions.get(page.revision) ?? []), page]);
  const complete = [...revisions.values()].filter((pages) => {
    const first = pages[0];
    return pages.length === Math.max(1, first.totalPages) && pages.every((page) => page.total === first.total && page.totalPages === first.totalPages) && new Set(pages.map((page) => page.page)).size === pages.length;
  }).sort((a,b) => Math.max(...b.map((page) => page.cachedAt)) - Math.max(...a.map((page) => page.cachedAt)))[0];
  const saved = complete ? { rows: complete.sort((a,b) => a.page-b.page).flatMap((page) => page.rows), label: complete[0].label, cachedAt: Math.max(...complete.map((page) => page.cachedAt)) } : legacy;
  return <section className="space-y-4" aria-labelledby="offline-voucher-list-heading"><h2 id="offline-voucher-list-heading" className="text-xl font-semibold">Saved Vouchers</h2><p>Read-only Daybook rows. Creating, opening, editing, finalizing, importing, or posting vouchers requires a connection.</p>
    {!saved ? <p role="status">No exact saved Daybook period is available as a voucher list.</p> : <><p>Exact saved scope {saved.label || "all available dates"} · captured {new Date(saved.cachedAt).toLocaleString()}</p><table><thead><tr><th>Date</th><th>Type</th><th>Location</th><th>Amount</th><th>Status</th></tr></thead><tbody>{saved.rows.map((row,index) => <tr key={`${row.createdAt}-${index}`}><td>{row.voucherDate}</td><td>{row.voucherType}</td><td>{row.locationName || "—"}</td><td>{row.totalAmount} {row.currency}</td><td>{row.optional ? "Optional" : "Posted"}</td></tr>)}</tbody></table></>}
  </section>;
}
