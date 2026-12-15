import { preview, cost, type InputCharge } from "@shared/salesTransferCharges";
import { ChargeEditor } from "../vouchers/sales-transfer/ChargeEditor";
import { useState, useEffect, useRef } from "react";
import { apiRequest } from "@/lib/queryClient";
const endpoint = "/api/intercompany-container-trading/resales";
type PoFile = { orderId: string; poNumber: string; destination: string; value: string; date: string };
type Order = {
  id: string;
  version: number;
  sourceCharges: string;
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
  const [payees, setPayees] = useState<{ id: number; name: string }[]>([]);
  const [extras, setExtras] = useState<Record<string, InputCharge[]>>({});
  const base = (o: Order) => cost(o.value, [{ amount: o.sourceCharges }]);
  const full = (o: Order) => preview(base(o), extras[o.id] ?? []);
  const [files, setFiles] = useState<PoFile[]>([]);
  const [canExport, setCanExport] = useState(false);
  const [filter, setFilter] = useState("");
  const [limit, setLimit] = useState(10);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const matches = files.filter((f) =>
    [f.poNumber, f.destination, f.date].join(" ").toLowerCase().includes(filter.trim().toLowerCase()),
  );
  async function download(f: PoFile) {
    if (!mounted.current) return;
    setBusy(f.orderId);
    setError("");
    try {
      const query = new URLSearchParams({ orderId: f.orderId, companyId: String(companyId) });
      const response = await apiRequest("GET", endpoint + "/workbook?" + query.toString());
      if (!response.headers.get("Content-Type")?.includes("spreadsheetml.sheet")) throw new Error();
      const blob = await response.blob();
      if (!mounted.current) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = f.poNumber.replace(/[^a-zA-Z0-9_-]/g, "_") + ".xlsx";
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch {
      setError(
        "Excel download failed for " + f.poNumber + ". Refresh and retry the download below. The PO is already posted.",
      );
    } finally {
      setBusy("");
    }
  }
  const [orders, setOrders] = useState<Order[]>();
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState("");
  const [busy, setBusy] = useState("");
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let active = true;
    setOrders(undefined);
    setFiles([]);
    setCanExport(false);
    setError("");
    apiRequest("GET", endpoint)
      .then((r) => r.json())
      .then((data) => {
        if (data.companyId !== companyId) throw new Error();
        if (active) {
          setOrders(data.orders);
          setPayees(data.payees);
          setExtras({});
          setFiles(data.files);
          setCanExport(data.canExport);
        }
      })
      .catch(() => {
        if (active) setError("Could not load the resale queue. Check Properties access and refresh.");
      });
    return () => {
      active = false;
    };
  }, [companyId, refresh]);
  async function sell(o: Order) {
    const total = full(o);
    if (!total) return;
    if (
      busy ||
      !window.confirm(
        "Sell " +
          o.number +
          " to " +
          o.destinationName +
          " at cost for USD " +
          total +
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
          charges: extras[o.id] ?? [],
        })
      ).json();
      if (!mounted.current) return;
      setExtras((old) => {
        const next = { ...old };
        delete next[o.id];
        return next;
      });
      setOrders((old) => old?.filter((item) => item.id !== o.id));
      setReceipt(o.destinationName + " · OTW PO " + result.poNumber + " created. Awaiting offload.");
      if (canExport) {
        const file = {
          orderId: o.id,
          poNumber: result.poNumber,
          destination: o.destinationName,
          value: total,
          date: o.date,
        };
        setFiles((old) => [file, ...old.filter((f) => f.orderId !== file.orderId)]);
        setFilter("");
        setLimit(10);
        await download(file);
      }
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
          onClick={() => {
            if (
              !Object.values(extras).some((rows) => rows.length) ||
              window.confirm("Discard unposted charges and refresh?")
            )
              setRefresh((n) => n + 1);
          }}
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
        <fieldset
          disabled={!!busy}
          key={o.id}
          className="flex min-w-0 flex-wrap items-center justify-between gap-3 border-t pt-3 text-sm"
        >
          <div className="min-w-0 break-words">
            <strong>
              {o.number} · Goods USD {o.value} · Source charges USD {o.sourceCharges}
            </strong>
            <p>
              {o.sourceName} → {o.destinationName} · {o.date}
            </p>
            <p>Properties supplier · {o.partnerName}</p>
            <p>Destination supplier · {o.destinationSupplier || "Not configured"}</p>
          </div>
          <ChargeEditor
            base={base(o)}
            payees={payees}
            rows={extras[o.id] ?? []}
            change={(charges) => setExtras((old) => ({ ...old, [o.id]: charges }))}
          />
          {o.policy && o.ar && o.git && o.destinationSupplier ? (
            <button
              type="button"
              className="min-h-11 rounded-md bg-primary px-4 text-primary-foreground disabled:opacity-50"
              disabled={!!busy || !full(o)}
              onClick={() => sell(o)}
            >
              {busy === o.id ? "Posting…" : "Sell to " + o.destinationName + " at cost"}
            </button>
          ) : (
            <p>Complete destination trading setup before selling.</p>
          )}
        </fieldset>
      ))}
      {canExport && files.length > 0 && (
        <div className="space-y-2 border-t pt-3 text-sm">
          <h3 className="font-medium">Destination PO downloads</h3>
          <p>
            One Excel file per order. These POs are already posted in the destination company. Do not import them again.
          </p>
          <input
            type="search"
            aria-label="Find a destination PO"
            className="min-h-10 w-full rounded-md border bg-background px-3"
            placeholder="Search PO, company or date"
            value={filter}
            onChange={(e) => {
              setFilter(e.target.value);
              setLimit(10);
            }}
          />
          {!matches.length && <p>No matching orders.</p>}
          {matches.slice(0, limit).map((f) => (
            <div key={f.orderId} className="flex flex-wrap items-center justify-between gap-2 py-1">
              <div className="min-w-0 break-words">
                <strong>{f.poNumber}</strong>
                <p>
                  {f.destination} · {f.date} · USD {f.value}
                </p>
              </div>
              <button
                type="button"
                className="min-h-11 rounded-md border px-3 disabled:opacity-50"
                disabled={!!busy}
                aria-label={"Download " + f.poNumber + ".xlsx"}
                onClick={() => download(f)}
              >
                {busy === f.orderId ? "Preparing…" : "Download Excel"}
              </button>
            </div>
          ))}
          {matches.length > limit && (
            <button type="button" onClick={() => setLimit((n) => n + 10)}>
              Show more orders
            </button>
          )}
        </div>
      )}
    </section>
  );
}
