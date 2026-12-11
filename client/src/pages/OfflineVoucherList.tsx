import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";
type Voucher = { voucherType?: string; voucherDate?: string; optional?: boolean; totalAmount?: string | number; currency?: string; locationName?: string; createdAt?: string };
function parse(read: SavedStockQueryRead, now: number) {
  if (!["/daybook", "/pos-daybook"].includes(read.page) || read.expiresAt <= now || read.cachedAt > now || read.variants.length) return null;
  const url = new URL(read.label, "https://offline.invalid");
  if (url.pathname !== "/api/vouchers" || [...url.searchParams.keys()].some((key) => !["startDate", "endDate", "locationId"].includes(key))) return null;
  try { const rows = JSON.parse(read.body); return Array.isArray(rows) ? { rows: rows as Voucher[], label: url.search, cachedAt: read.cachedAt } : null; } catch { return null; }
}
export function OfflineVoucherList({ reads, now }: { reads: readonly SavedStockQueryRead[]; now: number }) {
  const saved = reads.map((read) => parse(read, now)).filter((value): value is NonNullable<ReturnType<typeof parse>> => value !== null).sort((a,b) => b.cachedAt-a.cachedAt)[0];
  return <section className="space-y-4" aria-labelledby="offline-voucher-list-heading"><h2 id="offline-voucher-list-heading" className="text-xl font-semibold">Saved Vouchers</h2><p>Read-only Daybook rows. Creating, opening, editing, finalizing, importing, or posting vouchers requires a connection.</p>
    {!saved ? <p role="status">No exact saved Daybook period is available as a voucher list.</p> : <><p>Exact saved scope {saved.label || "all available dates"} · captured {new Date(saved.cachedAt).toLocaleString()}</p><table><thead><tr><th>Date</th><th>Type</th><th>Location</th><th>Amount</th><th>Status</th></tr></thead><tbody>{saved.rows.map((row,index) => <tr key={`${row.createdAt}-${index}`}><td>{row.voucherDate}</td><td>{row.voucherType}</td><td>{row.locationName || "—"}</td><td>{row.totalAmount} {row.currency}</td><td>{row.optional ? "Optional" : "Posted"}</td></tr>)}</tbody></table></>}
  </section>;
}
