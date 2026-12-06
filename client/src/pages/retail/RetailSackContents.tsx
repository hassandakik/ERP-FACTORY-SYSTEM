import { useSackContents } from "./useSackContents";
import { fields, empty, type ContentsProps } from "./retailSackContentsForm";
export type { SackContentsRecord, SackItem } from "./retailSackContentsForm";
import { SpreadsheetContents, SavedContents } from "./RetailSackContentsPreview";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { SackContentsView } from "./useSackContents";
export function RetailSackContents(props: ContentsProps) {
  const view = useSackContents(props);
  const { record, rows, quantity, average, error, notice } = view;
  return (
    <div className="space-y-4 rounded-lg border p-4">
      <div>
        <h4 className="font-semibold">Sack items</h4>
        <p className="text-sm text-muted-foreground">
          Record the physical pieces inside this sack. Saving contents does not add sellable stock or post another
          supplier credit.
        </p>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 text-sm">
        <div className="rounded border p-2">
          Item rows <strong className="block">{rows.length.toLocaleString()}</strong>
        </div>
        <div className="rounded border p-2">
          Total pieces <strong className="block">{quantity.toLocaleString()}</strong>
        </div>
        <div className="rounded border p-2">
          Sack cost{" "}
          <strong className="block">
            {record.currency} {record.totalCost}
          </strong>
        </div>
        <div className="rounded border p-2">
          Average cost / piece (USD){" "}
          <strong className="block">{record.contentsPreview?.averageCost ?? average ?? "—"}</strong>
        </div>
      </div>
      <ManualContents view={view} />
      <SpreadsheetContents view={view} />
      <SavedContents view={view} />
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="text-sm">
          {notice}
        </p>
      )}
    </div>
  );
}
function ManualContents({ view }: { view: SackContentsView }) {
  const { edit, form, setForm, busy, editLocked, valid, saveItem, update, setEdit, setEditVersion } = view;
  const changeText = (field: Exclude<keyof typeof form, "imageUrls">, value: string) =>
    setForm((previous) => ({ ...previous, [field]: value }));
  return (
    <section className="space-y-2 rounded-md border p-3">
      <h5 className="font-medium">{edit === null ? "Add an item manually" : "Edit item #" + edit}</h5>
      <div className="grid gap-2 sm:grid-cols-3">
        {fields.map(([key, label, max]) => (
          <label key={key} className="text-sm">
            {label}
            <Input
              disabled={editLocked}
              value={form[key]}
              maxLength={max}
              onChange={(e) => changeText(key, e.currentTarget.value)}
            />
          </label>
        ))}
        <label className="text-sm">
          Quantity
          <Input
            inputMode="numeric"
            disabled={editLocked}
            value={form.quantity}
            onChange={(e) => changeText("quantity", e.currentTarget.value)}
          />
        </label>
        <label className="text-sm">
          Selling price (USD)
          <Input
            inputMode="decimal"
            disabled={editLocked}
            value={form.sellingPrice}
            onChange={(e) => changeText("sellingPrice", e.currentTarget.value)}
          />
        </label>
      </div>
      <ItemPhotos view={view} />
      <div className="flex gap-2">
        <Button disabled={busy || !valid} onClick={saveItem}>
          {update.isPending ? "Saving…" : edit === null ? "Add item" : "Save changes"}
        </Button>
        {edit !== null && (
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => {
              setEdit(null);
              setEditVersion(null);
              setForm(empty());
            }}
          >
            Cancel edit
          </Button>
        )}
      </div>
    </section>
  );
}
function ItemPhotos({ view }: { view: SackContentsView }) {
  const { form, setForm, editLocked, addPhoto } = view;
  return (
    <div className="flex flex-wrap gap-2 items-center">
      {form.imageUrls.map((url) => (
        <div key={url} className="flex flex-col items-center">
          <img src={url} alt="Item photo" className="h-16 w-16 rounded object-cover" />
          <Button
            size="sm"
            variant="ghost"
            disabled={editLocked}
            onClick={() => setForm((p) => ({ ...p, imageUrls: p.imageUrls.filter((v) => v !== url) }))}
          >
            Remove
          </Button>
        </div>
      ))}
      <label className="text-sm">
        Item photos (optional, max 4)
        <Input
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          disabled={editLocked || form.imageUrls.length >= 4}
          onChange={(e) => {
            const input = e.target.files?.[0];
            e.target.value = "";
            if (input) void addPhoto(input);
          }}
        />
      </label>
    </div>
  );
}
