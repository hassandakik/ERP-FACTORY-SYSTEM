import { useMemo, useState } from "react";
import { itemKey, quote, type Catalog, type Stock } from "@shared/salesTransferDraft";
import type { Editor } from "./draftModel";

type Props = {
  data: Catalog;
  draft: Editor;
  change: (key: string, value: string) => void;
};

export const field = "mt-1 h-10 w-full rounded-md border bg-background px-3 text-sm text-foreground";
export const button =
  "min-h-10 rounded-md border bg-background px-3 py-2 text-sm font-medium hover:bg-muted disabled:opacity-50";

function StockLine({ row, location, draft, change, data }: Props & { row: Stock; location: string }) {
  const key = itemKey(row);
  const qty = draft.quantities[key] ?? "";
  const cost = quote(row, qty || row.available);
  const rate = cost?.rate ? Number(cost.rate).toFixed(4) : "—";
  const invalid = !!qty && !cost;
  return (
    <tr className={invalid ? "border-b bg-destructive/10" : "border-b"}>
      <td className="break-words p-2 text-left md:p-3">
        <div className="font-medium">{row.name}</div>
        <div className="text-xs text-muted-foreground">
          {row.code} · {location}
        </div>
        <div className="mt-1 text-xs md:hidden">
          Available {Number(row.available)}
          {data.costs && " · Avg. " + rate}
        </div>
        {row.blocked && <span className="text-xs text-destructive">Unavailable or missing cost</span>}
      </td>
      <td className="hidden p-2 md:table-cell">{Number(row.available)}</td>
      {data.costs && <td className="hidden p-2 md:table-cell">{rate}</td>}
      <td className="p-2">
        <div className="flex items-center justify-end gap-2">
          <input
            className="h-10 w-16 md:w-24 rounded border bg-background px-2 text-right aria-invalid:border-destructive"
            aria-label={row.code + " quantity at " + location}
            inputMode="decimal"
            value={qty}
            placeholder="0"
            readOnly={!!draft.entire || row.blocked}
            aria-invalid={invalid}
            onChange={(e) => change(key, e.target.value)}
          />
          {!draft.entire && (
            <button
              type="button"
              disabled={row.blocked && !qty}
              className="min-h-10 min-w-11 text-xs text-primary"
              onClick={() => change(key, qty ? "" : row.available)}
            >
              {qty ? "Clear" : "All"}
            </button>
          )}
        </div>
        {data.costs && qty && (
          <div className="mt-1 text-xs font-medium md:hidden">
            {data.currency} {cost?.amount ?? "—"}
          </div>
        )}
      </td>
      {data.costs && <td className="hidden p-3 font-medium md:table-cell">{qty ? (cost?.amount ?? "—") : "—"}</td>}
    </tr>
  );
}

export default function StockPicker(props: Props) {
  const { data, draft } = props;
  const [search, setSearch] = useState("");
  const [location, setLocation] = useState(0);
  const [selected, setSelected] = useState(false);
  const [page, setPage] = useState(0);
  const names = useMemo(() => new Map(data.locations.map((l) => [l.id, l.name])), [data]);
  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();
    return data.inventory.filter((r) => {
      const picked = !!draft.quantities[itemKey(r)];
      return (
        (picked || Number(r.available) > 0) &&
        (!selected || picked) &&
        (!(draft.entire || location) || r.locationId === (draft.entire || location)) &&
        (!term || [r.name, r.code, ...r.aliases].some((s) => s.toLowerCase().includes(term)))
      );
    });
  }, [data, draft, location, search, selected]);
  const pages = Math.max(1, Math.ceil(rows.length / 40));
  const current = Math.min(page, pages - 1);
  return (
    <div className="overflow-hidden rounded-lg border">
      <div className="flex flex-wrap items-center gap-2 p-3">
        {!draft.entire && (
          <select
            className={field + " sm:max-w-52"}
            aria-label="Filter locations"
            value={location}
            onChange={(e) => {
              setLocation(Number(e.target.value));
              setPage(0);
            }}
          >
            <option value={0}>All source locations</option>
            {data.locations.map((l) => (
              <option value={l.id} key={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        )}
        <input
          type="search"
          className={field + " min-w-36 flex-1"}
          placeholder="Search name, code or alias"
          aria-label="Find stock"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(0);
          }}
        />
        <button
          type="button"
          className={button + " aria-pressed:bg-muted"}
          aria-pressed={selected}
          onClick={() => {
            setSelected(!selected);
            setPage(0);
          }}
        >
          {selected ? "Show all items" : "Selected only"}
        </button>
      </div>
      <div className="max-h-[48vh] overflow-auto">
        <table className="w-full table-fixed text-right md:table-auto text-sm tabular-nums">
          <thead className="sticky top-0 bg-muted text-xs">
            <tr>
              <th className="p-2 md:min-w-40 text-left">Item and source</th>
              <th className="hidden p-2 md:table-cell">Available</th>
              {data.costs && <th className="hidden p-2 md:table-cell">Avg. cost</th>}
              <th className="w-36 p-2 md:w-auto">Order qty</th>
              {data.costs && <th className="hidden p-3 md:table-cell">Amount</th>}
            </tr>
          </thead>
          <tbody>
            {rows.slice(current * 40, current * 40 + 40).map((row) => (
              <StockLine key={itemKey(row)} {...props} row={row} location={names.get(row.locationId) ?? ""} />
            ))}
          </tbody>
        </table>
        {!rows.length && <p className="p-6 text-center text-sm text-muted-foreground">No matching stock.</p>}
      </div>
      <div className="flex items-center justify-between gap-2 p-2 text-xs">
        <span>
          {rows.length} rows · Page {current + 1} of {pages}
        </span>
        {pages > 1 && (
          <div className="flex gap-1">
            <button type="button" className={button} disabled={!current} onClick={() => setPage(current - 1)}>
              Previous
            </button>
            <button
              type="button"
              className={button}
              disabled={current + 1 >= pages}
              onClick={() => setPage(current + 1)}
            >
              Next
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
