import type { Catalog, Choice } from "@shared/salesTransferDraft";
import type { Editor } from "./draftModel";
import { field } from "./StockPicker";

function ChoiceField({
  label,
  options,
  value,
  set,
  locked = false,
}: {
  label: string;
  options: Choice[];
  value: number;
  set: (id: number) => void;
  locked?: boolean;
}) {
  return (
    <label className="min-w-0 text-sm">
      {label}
      <select className={field} disabled={locked} value={value} onChange={(e) => set(Number(e.target.value))}>
        <option value={0}>Choose {label.toLowerCase()}</option>
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.name}
          </option>
        ))}
      </select>
    </label>
  );
}

export function OrderDetails({
  data,
  draft,
  update,
  whole,
}: {
  data: Catalog;
  draft: Editor;
  update: (change: Partial<Editor>) => void;
  whole: (location: number) => void;
}) {
  return (
    <div className="grid gap-3 rounded-lg border bg-card p-4 sm:grid-cols-2 xl:grid-cols-4">
      <ChoiceField
        label="Supplier"
        options={data.suppliers}
        value={draft.supplier}
        set={(supplier) => update({ supplier })}
      />
      <ChoiceField
        label="Properties company"
        options={data.properties}
        value={draft.properties}
        locked={!!draft.version}
        set={(properties) => update({ properties })}
      />
      <ChoiceField
        label="ERP destination"
        options={data.destinations}
        value={draft.destination}
        locked={!!draft.version}
        set={(destination) => update({ destination })}
      />
      <label className="min-w-0 text-sm">
        Order date
        <input type="date" className={field} value={draft.date} onChange={(e) => update({ date: e.target.value })} />
      </label>
      <label className="min-w-0 text-sm sm:col-span-2">
        Stock selection
        <select
          className={field}
          value={draft.entire ?? 0}
          disabled={!!draft.version}
          onChange={(e) => whole(Number(e.target.value))}
        >
          <option value={0}>Choose items from multiple locations</option>
          {data.locations.map((l) => (
            <option key={l.id} value={l.id}>
              Entire location · {l.name}
            </option>
          ))}
        </select>
      </label>
      <label className="min-w-0 text-sm sm:col-span-2">
        Order notes
        <input
          className={field}
          maxLength={500}
          value={draft.note}
          onChange={(e) => update({ note: e.target.value })}
        />
      </label>
    </div>
  );
}
