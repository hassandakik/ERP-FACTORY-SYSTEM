import { TransferHistory } from "./TransferHistory";
import { CorrectionPanel } from "./CorrectionPanel";
import type { InputCharge } from "@shared/salesTransferCharges";
import { useEffect, useMemo, useState } from "react";
import { apiRequest } from "@/lib/queryClient";
import { itemKey, type Catalog } from "@shared/salesTransferDraft";
import { allPositive, calculate, exportNegative, newDraft, type Editor } from "./draftModel";
import { SourcePreview } from "./SourcePreview";
import { OrderDetails } from "./OrderDetails";
import StockPicker, { button, field } from "./StockPicker";

const endpoint = "/api/stock-transfers/sales-drafts";

async function fetchCatalog(companyId: number): Promise<Catalog> {
  const data: Catalog = await (await apiRequest("GET", endpoint)).json();
  if (data.source !== companyId) throw new Error("Company changed. Reopen Sales Transfer.");
  return data;
}

export default function SalesTransfer({ companyId }: { companyId: number }) {
  const [catalog, setCatalog] = useState<Catalog>();
  const [attempt, retry] = useState(0);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let current = true;
    setFailed(false);
    fetchCatalog(companyId)
      .then((data) => {
        if (current) setCatalog(data);
      })
      .catch(() => {
        if (current) setFailed(true);
      });
    return () => {
      current = false;
    };
  }, [companyId, attempt]);
  if (failed)
    return (
      <p role="alert">
        Could not load sales transfers. Check your connection and transfer access.{" "}
        <button type="button" className={button} onClick={() => retry(attempt + 1)}>
          Retry
        </button>
      </p>
    );
  if (!catalog || catalog.source !== companyId) return <p role="status">Loading available inventory…</p>;
  return <EditorPanel key={companyId} initial={catalog} />;
}

function EditorPanel({ initial }: { initial: Catalog }) {
  const [data, setData] = useState(initial);
  const [draft, setDraft] = useState(() => newDraft(initial));
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const summary = useMemo(() => calculate(data, draft), [data, draft]);
  const locationNames = useMemo(() => new Map(data.locations.map((l) => [l.id, l.name])), [data]);
  const excluded = useMemo(
    () => data.inventory.filter((s) => draft.entire === s.locationId && Number(s.available) < 0),
    [data, draft.entire],
  );

  function update(changes: Partial<Editor>) {
    setDirty(true);
    setMessage("");
    setError("");
    setDraft((prev) => ({ ...prev, ...changes, requestKey: crypto.randomUUID() }));
  }

  function change(key: string, value: string) {
    const quantities = { ...draft.quantities };
    if (value) quantities[key] = value;
    else delete quantities[key];
    update({ quantities });
  }

  function open(id: string, current = data) {
    if (dirty && !window.confirm("Discard unsaved changes to this order?")) return;
    const saved = current.drafts.find((d) => d.id === id);
    setDraft(
      saved
        ? {
            ...saved,
            note: saved.note === "Sales transfer draft" ? "" : saved.note,
            requestKey: crypto.randomUUID(),
            quantities: Object.fromEntries(saved.lines.map((l) => [itemKey(l), l.quantity])),
          }
        : newDraft(current),
    );
    setDirty(false);
    setError("");
    setMessage("");
  }

  function whole(location: number) {
    if (
      Object.keys(draft.quantities).length &&
      !window.confirm("Replace the selected quantities with this location selection?")
    )
      return;
    update({ entire: location || null, quantities: location ? allPositive(data, location) : {} });
  }

  async function refresh() {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const catalog = await fetchCatalog(data.source);
      setData(catalog);
      setMessage("Inventory refreshed. Reopen a saved draft to load its latest version.");
    } catch {
      setError("Inventory refresh failed. Your selections were kept.");
    } finally {
      setBusy(false);
    }
  }

  async function confirmOrder(supplier: number, charges: InputCharge[]) {
    if (busy || dirty || summary.problem) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await apiRequest("POST", endpoint + "/confirm", {
        source: data.source,
        orderId: draft.id,
        expectedVersion: draft.version,
        requestKey: draft.requestKey,
        supplier,
        charges,
      });
      const receipt = await response.json();
      setMessage("Transfer confirmed · OTW PO " + receipt.poNumber + " · Awaiting resale.");
      try {
        const next = await fetchCatalog(data.source);
        setData(next);
        setDraft(newDraft(next));
      } catch {
        const next = { ...data, inventory: [], drafts: data.drafts.filter((d) => d.id !== draft.id) };
        setData(next);
        setDraft(newDraft(next));
        setError("Transfer posted. Refresh inventory before starting another order.");
      }
    } catch (e) {
      setError(
        e instanceof Error && /^(403|409)/.test(e.message)
          ? e.message
          : "Could not verify confirmation. Check the OTW list and refresh before retrying.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (summary.problem || busy || !dirty) return;
    setBusy(true);
    setMessage("");
    setError("");
    const body = {
      id: draft.id,
      requestKey: draft.requestKey,
      version: draft.version,
      source: data.source,
      properties: draft.properties,
      destination: draft.destination,
      supplier: draft.supplier,
      entire: draft.entire,
      date: draft.date,
      note: draft.note,
      lines: summary.lines,
    };
    try {
      const response = await apiRequest(draft.version ? "PATCH" : "POST", endpoint, body);
      const result: { number: string; version: number; savedValue: string | null } = await response.json();
      const next = {
        ...draft,
        savedValue: result.savedValue,
        number: result.number,
        version: result.version,
        requestKey: crypto.randomUUID(),
      };
      setDraft(next);
      setDirty(false);
      setData({ ...data, drafts: [{ ...next, lines: summary.lines }, ...data.drafts.filter((d) => d.id !== next.id)] });
      setMessage(result.number + " saved · Version " + result.version + ". No stock or accounts changed.");
    } catch (e) {
      setError(
        e instanceof Error && e.message.length < 220
          ? e.message
          : "Save failed. Refresh inventory and check your saved drafts before retrying.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <fieldset disabled={busy} className="min-w-0 space-y-4" aria-busy={busy}>
      {data.canReview && data.posted && <TransferHistory source={data.source} endpoint={endpoint} />}
      {!!data.posted?.length && (
        <CorrectionPanel
          orders={data.posted}
          source={data.source}
          disabled={dirty}
          setBusy={setBusy}
          complete={async (id) => {
            const next = await fetchCatalog(data.source);
            setData(next);
            open(id ?? "", next);
            setMessage(
              id
                ? "Original reversed. Review the replacement and re-enter any charges before confirming."
                : "Transfer reversed. Stock restored.",
            );
          }}
        />
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold">
            {draft.number || "New sales transfer"}
            {dirty ? " · Unsaved" : ""}
          </h2>
          <p className="text-sm text-muted-foreground">Draft only. Saving does not reserve stock or post a voucher.</p>
        </div>
        <div className="flex max-w-full flex-wrap items-center gap-2">
          <select
            className={field + " sm:max-w-56"}
            value=""
            aria-label="Open saved draft"
            onChange={(e) => open(e.target.value)}
          >
            <option value="" disabled>
              Saved drafts ({data.drafts.length})
            </option>
            {data.drafts.map((d) => (
              <option key={d.id} value={d.id}>
                {d.number} · {d.date} · {d.lines.length} rows
              </option>
            ))}
          </select>
          <button type="button" className={button} onClick={() => open("")}>
            New order
          </button>
          <button type="button" className={button} onClick={refresh}>
            Refresh stock
          </button>
        </div>
      </div>
      <OrderDetails data={data} draft={draft} update={update} whole={whole} />
      {(!data.properties.length || !data.destinations.length) && (
        <p role="alert">An accessible Properties company and a second ERP company are needed to save a draft.</p>
      )}
      {draft.entire && (
        <div className="flex flex-wrap items-center gap-3 rounded-md bg-muted p-3 text-sm">
          <span>All positive quantities · {excluded.length} negative rows excluded</span>
          {excluded.length > 0 && (
            <details>
              <summary className="cursor-pointer">View exclusions</summary>
              <ul className="max-h-36 overflow-auto">
                {excluded.map((r) => (
                  <li key={itemKey(r)}>
                    {r.code} · {r.name} · {r.available}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {excluded.length > 0 && data.canExport && (
            <button
              type="button"
              className={button}
              onClick={() => exportNegative(data, excluded).catch(() => setError("Could not export negative stock."))}
            >
              Download exclusions (.xlsx)
            </button>
          )}
          {summary.changed && (
            <button type="button" className={button} onClick={() => whole(draft.entire ?? 0)}>
              Reload all positive stock
            </button>
          )}
        </div>
      )}
      <StockPicker key={draft.id + "-" + draft.entire} data={data} draft={draft} change={change} />
      {summary.missing > 0 && !draft.entire && (
        <button
          type="button"
          className={button}
          onClick={() =>
            update({
              quantities: Object.fromEntries(summary.selected.map((r) => [itemKey(r), draft.quantities[itemKey(r)]])),
            })
          }
        >
          Remove {summary.missing} unavailable rows
        </button>
      )}
      <div className="rounded-lg border bg-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-sm text-muted-foreground">
              {summary.selected.length} selected rows · {new Set(summary.selected.map((r) => r.locationId)).size}{" "}
              locations
            </div>
            <div className="text-lg font-semibold tabular-nums">
              {summary.quantity} units {data.costs && " · " + data.currency + " " + summary.amount}
            </div>
          </div>
          <button
            type="button"
            className="min-h-11 rounded-md bg-primary px-5 text-sm font-semibold text-primary-foreground disabled:opacity-50"
            disabled={!!summary.problem || !dirty || busy}
            onClick={save}
          >
            {draft.version ? "Save changes" : "Save draft"}
          </button>
        </div>
        {!!summary.selected.length && (
          <details className="mt-2 text-sm">
            <summary className="cursor-pointer">Review by location</summary>
            {Array.from(new Set(summary.selected.map((s) => s.locationId))).map((id) => (
              <div key={id}>
                {locationNames.get(id)} · {summary.selected.filter((s) => s.locationId === id).length} rows
              </div>
            ))}
          </details>
        )}
        {data.canReview && draft.version > 0 && !dirty && (
          <SourcePreview
            key={draft.id + ":" + draft.version}
            onConfirm={confirmOrder}
            data={data}
            draft={draft}
            problem={!!summary.problem}
            currentValue={summary.amount}
          />
        )}
        {summary.problem && <p className="mt-2 text-sm text-muted-foreground">{summary.problem}</p>}
        {error && (
          <p role="alert" className="mt-2 text-sm text-destructive">
            {error}
          </p>
        )}
        {message && (
          <p role="status" className="mt-2 text-sm">
            {message}
          </p>
        )}
      </div>
    </fieldset>
  );
}
