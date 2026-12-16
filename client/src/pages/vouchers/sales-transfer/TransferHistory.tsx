import { useState } from "react";
import { apiRequest } from "@/lib/queryClient";
import type { HistoryPage } from "@shared/salesTransferTracking";
import { button, field } from "./StockPicker";

export function TransferHistory({ source, endpoint }: { source: number; endpoint: string }) {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [data, setData] = useState<HistoryPage>();
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  async function read(index: number) {
    setLoading(true);
    setFailed(false);
    setData(undefined);
    try {
      const query = new URLSearchParams({ history: "1", search, page: String(index) });
      const result: HistoryPage = await (await apiRequest("GET", endpoint + "?" + query)).json();
      if (result.source !== source) throw new Error("Company changed");
      setData(result);
      setPage(index);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }
  return (
    <details
      className="rounded-lg border p-3"
      onToggle={(e) => {
        if (e.currentTarget.open && !loading) void read(0);
      }}
    >
      <summary className="cursor-pointer font-semibold">Transfer history &amp; tracking</summary>
      <fieldset disabled={loading} className="mt-3 flex flex-wrap gap-2">
        <input
          className={field}
          aria-label="Search transfer history"
          placeholder="Order, company, PO or container"
          value={search}
          maxLength={100}
          onChange={(e) => {
            setSearch(e.target.value);
            setData(undefined);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void read(0);
            }
          }}
        />
        <button type="button" className={button} onClick={() => read(0)}>
          Search / refresh
        </button>
      </fieldset>
      {loading && <p role="status">Loading history…</p>}
      {failed && <p role="alert">Could not load history. Check company access and retry.</p>}
      {data && (
        <>
          {!data.orders.length && <p>No matching transfers.</p>}
          {data.orders.map((o) => (
            <details key={o.id} className="mt-2 border-t py-2 text-sm break-words">
              <summary className="cursor-pointer">
                <strong>
                  {o.number} · {o.status}
                </strong>{" "}
                · {o.properties} → {o.destination} · {o.revisions[0].date}
              </summary>
              <p>
                Properties PO {o.firstPo ?? "—"} · Destination PO {o.secondPo ?? "—"} · Container {o.container ?? "—"}
              </p>
              {o.receipts.map((r) => (
                <p key={r.id} className="my-2 font-medium">
                  {r.active ? "Active" : "Reversed"} receipt #{r.id} · {r.date} · Location #{r.location} · Voucher #
                  {r.voucher} · Resale {o.currency} {r.cost} · Local charges {o.currency} {r.local} · Received value{" "}
                  {o.currency} {r.inventoryValue}
                </p>
              ))}
              <ol>
                {o.revisions.map((v) => (
                  <li key={v.version} className="mt-2 border-l-2 pl-2">
                    <strong>
                      v{v.version} · {v.action} · {v.state.replaceAll("_", " ")}
                    </strong>{" "}
                    · Effective {v.date}
                    <p>
                      {v.quantity ?? "—"} units · Goods {o.currency} {v.goods} · Charges {o.currency} {v.charges}
                      {v.vouchers.length > 0 && " · Vouchers " + v.vouchers.join(", ")}
                    </p>
                    <p>{v.reason}</p>
                    <small>
                      Recorded {new Date(v.recorded).toLocaleString()} by {v.actor}
                    </small>
                  </li>
                ))}
              </ol>
            </details>
          ))}
          <div className="mt-2 flex items-center gap-2">
            <button type="button" className={button} disabled={!page} onClick={() => read(page - 1)}>
              Previous
            </button>
            Page {page + 1}
            <button type="button" className={button} disabled={!data.more} onClick={() => read(page + 1)}>
              Next
            </button>
          </div>
        </>
      )}
    </details>
  );
}
