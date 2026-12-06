import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import type { LocationInventoryView, Status } from "./useRetailSackLocationInventory";
const selectClass = "h-10 w-full rounded-md border border-input bg-background px-2 text-sm";
export function StockFilters({ view }: { view: LocationInventoryView }) {
  const { draft, set, locations, suppliers, supplierName, data } = view;

  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <label className="text-sm">
        Current location
        <select className={selectClass} value={draft.locationId} onChange={(e) => set({ locationId: e.target.value })}>
          <option value="">All locations</option>
          {locations.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
              {l.active === false ? " (inactive)" : ""}
            </option>
          ))}
        </select>
      </label>
      <StatusFilter view={view} />
      <label className="text-sm">
        Supplier
        <select className={selectClass} value={draft.supplierId} onChange={(e) => set({ supplierId: e.target.value })}>
          <option value="">All suppliers</option>
          {suppliers.data?.map((s) => (
            <option key={s.id} value={s.id}>
              {supplierName(s.id)}
            </option>
          ))}
        </select>
      </label>
      <label className="text-sm">
        Exact sack reference
        <Input
          maxLength={191}
          value={draft.sackReference}
          placeholder="Original reference or SACK-ID"
          onChange={(e) => set({ sackReference: e.target.value, sackId: "", sackIds: "" })}
        />
      </label>
      <label className="text-sm sm:col-span-2">
        Find item, SKU or barcode
        <Input value={draft.search} maxLength={240} onChange={(e) => set({ search: e.target.value })} />
      </label>
      {(["category", "brand", "size", "color"] as const).map((field) => {
        const values = [...new Set([...(data?.facets[field] ?? []), draft[field]].filter(Boolean))];
        return (
          <label className="text-sm capitalize" key={field}>
            {field}
            <select className={selectClass} value={draft[field]} onChange={(e) => set({ [field]: e.target.value })}>
              <option value="">All {field === "category" ? "categories" : field + "s"}</option>
              {values.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </label>
        );
      })}
    </div>
  );
}

export function SackSelectionFilter({ view }: { view: LocationInventoryView }) {
  const { optionSearch, setOptionSearch, setOptionOffset, draftIds, options, setSackLabels, set, optionOffset } = view;

  return (
    <div className="space-y-2 border-t pt-3">
      <p className="text-sm font-medium">Filter by submitted sacks</p>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          className="max-w-xs"
          value={optionSearch}
          maxLength={191}
          placeholder="Search sack references"
          onChange={(e) => {
            setOptionSearch(e.target.value);
            setOptionOffset(0);
          }}
        />
        <select
          className={selectClass + " max-w-md"}
          value=""
          aria-label="Add a sack to the filter"
          disabled={draftIds.length >= 200}
          onChange={(e) => {
            const id = e.target.value;
            if (!id || draftIds.includes(id)) return;
            const choice = options.data?.rows.find((s) => String(s.id) === id);
            if (choice) setSackLabels((previous) => ({ ...previous, [id]: choice.reference }));
            set({ sackId: "", sackIds: [...draftIds, id].join(","), sackReference: "" });
          }}
        >
          <option value="">Add a sack…</option>
          {options.data?.rows.map((s) => (
            <option value={s.id} key={s.id} disabled={draftIds.includes(String(s.id))}>
              {s.reference} · {s.code}
            </option>
          ))}
        </select>
        <Button
          size="sm"
          variant="outline"
          disabled={!optionOffset}
          onClick={() => setOptionOffset(Math.max(0, optionOffset - 50))}
        >
          Previous sacks
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={options.data?.nextOffset == null}
          onClick={() => setOptionOffset(options.data?.nextOffset ?? 0)}
        >
          Next sacks
        </Button>
      </div>
      <SelectedSackFilters view={view} />
      {options.isError && (
        <p role="alert" className="text-sm text-destructive">
          Sack options unavailable. Enter the exact reference instead.
        </p>
      )}
    </div>
  );
}

function StatusFilter({ view }: { view: LocationInventoryView }) {
  const { draft, set } = view;
  return (
    <label className="text-sm">
      Stock status
      <select className={selectClass} value={draft.status} onChange={(e) => set({ status: e.target.value as Status })}>
        <option value="remaining">Remaining stock</option>
        <option value="receiving">Receiving only</option>
        <option value="available">Available only</option>
        <option value="in_transit">In transit</option>
        <option value="all">All statuses / history</option>
        <option value="sold">Sold history</option>
        <option value="discarded">Discarded history</option>
      </select>
    </label>
  );
}

function SelectedSackFilters({ view }: { view: LocationInventoryView }) {
  const { draftIds, sackLabels, options, set } = view;
  return (
    !!draftIds.length && (
      <div className="flex flex-wrap items-center gap-2" aria-label="Sacks in filter">
        {draftIds.map((id) => {
          const label =
            sackLabels[id] ?? options.data?.rows.find((s) => String(s.id) === id)?.reference ?? "Sack #" + id;
          return (
            <Button
              key={id}
              size="sm"
              variant="outline"
              aria-label={"Remove " + label + " from filter"}
              onClick={() => set({ sackId: "", sackIds: draftIds.filter((value) => value !== id).join(",") })}
            >
              {label} ×
            </Button>
          );
        })}
        <Button size="sm" variant="ghost" onClick={() => set({ sackId: "", sackIds: "" })}>
          Clear sack filter
        </Button>
      </div>
    )
  );
}
