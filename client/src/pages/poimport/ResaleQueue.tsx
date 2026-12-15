import { useState, useEffect } from "react";
import { apiRequest } from "@/lib/queryClient";
const endpoint = "/api/intercompany-container-trading/resales";
type Order = {
  id: string;
  version: number;
  review: string;
  number: string;
  value: string;
  sourceName: string;
  destinationName: string;
  date: string;
  partnerName: string;
  destinationSupplier: string | null;
  policy: number | null;
  ar: number | null;
  git: number | null;
};
export function ResaleQueue({ companyId }: { companyId: number }) {
  const [orders, setOrders] = useState<Order[]>();
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState("");
  const [busy, setBusy] = useState("");
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let active = true;
    setOrders(undefined);
    setError("");
    apiRequest("GET", endpoint)
      .then((r) => r.json())
      .then((data) => {
        if (data.companyId !== companyId) throw new Error();
        if (active) setOrders(data.orders);
      })
      .catch(() => {
        if (active) setError("Could not load the resale queue. Check Properties access and refresh.");
      });
    return () => {
      active = false;
    };
  }, [companyId, refresh]);
  async function sell(o: Order) {
    if (
      busy ||
      !window.confirm(
        "Sell " +
          o.number +
          " to " +
          o.destinationName +
          " at cost for USD " +
          o.value +
          " dated " +
          o.date +
          "? This posts both vouchers and creates one OTW PO.",
      )
    )
      return;
    setBusy(o.id);
    setError("");
    setReceipt("");
    try {
      const result = await (
        await apiRequest("POST", endpoint, {
          companyId,
          orderId: o.id,
          version: o.version,
          requestKey: o.id,
          review: o.review,
        })
      ).json();
      setOrders((old) => old?.filter((item) => item.id !== o.id));
      setReceipt(o.destinationName + " · OTW PO " + result.poNumber + " created. Awaiting offload.");
    } catch (e) {
      setError(
        e instanceof Error && /^409/.test(e.message)
          ? e.message
          : "Could not verify the sale. Refresh and check the destination PO before retrying.",
      );
    } finally {
      setBusy("");
    }
  }
  return (
    <section aria-label="Sales transfers awaiting resale" className="space-y-3 rounded-lg border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">Sales transfers awaiting resale {orders && "(" + orders.length + ")"}</h2>
        <button
          type="button"
          className="rounded-md border px-3 py-2 text-sm"
          disabled={!!busy}
          onClick={() => setRefresh((n) => n + 1)}
        >
          Refresh transfers
        </button>
      </div>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      {receipt && <p role="status">{receipt}</p>}
      {!orders && !error && <p>Loading transfers…</p>}
      {orders?.map((o) => (
        <article key={o.id} className="flex flex-wrap items-center justify-between gap-3 border-t pt-3 text-sm">
          <div className="min-w-0 break-words">
            <strong>
              {o.number} · USD {o.value}
            </strong>
            <p>
              {o.sourceName} → {o.destinationName} · {o.date}
            </p>
            <p>Properties supplier · {o.partnerName}</p>
            <p>Destination supplier · {o.destinationSupplier || "Not configured"}</p>
          </div>
          {o.policy && o.ar && o.git && o.destinationSupplier ? (
            <button
              type="button"
              className="min-h-11 rounded-md bg-primary px-4 text-primary-foreground disabled:opacity-50"
              disabled={!!busy}
              onClick={() => sell(o)}
            >
              {busy === o.id ? "Posting…" : "Sell to " + o.destinationName + " at cost"}
            </button>
          ) : (
            <p>Complete destination trading setup before selling.</p>
          )}
        </article>
      ))}
    </section>
  );
}
