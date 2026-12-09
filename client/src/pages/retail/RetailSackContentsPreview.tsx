import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { SackContentsView } from "./useSackContents";
import { downloadSupplierTemplate } from "./retailSupplierImportSpreadsheet";
import { confirmAction } from "@/components/ConfirmHost";
import { excelLine, type SackItem } from "./retailSackContentsForm";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
export function SpreadsheetContents({ view }: { view: SackContentsView }) {
  const { file, setFile, reading, invalid, busy, editLocked, update, readFile, setError } = view;
  return (
    <section className="space-y-2 rounded-md border p-3">
      <h5 className="font-medium">Import items from Excel</h5>
      <p className="text-sm text-muted-foreground">
        Use the existing supplier import template. Cost Price is ignored; the confirmed sack cost determines the
        average. Files append to saved items.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          disabled={editLocked}
          onClick={() => void downloadSupplierTemplate().catch((e) => setError(String(e)))}
        >
          Download existing template
        </Button>
        <Input
          className="max-w-sm"
          type="file"
          accept=".xlsx,.csv"
          disabled={editLocked}
          onChange={(e) => {
            const input = e.target.files?.[0];
            e.target.value = "";
            if (input) void readFile(input);
          }}
        />
      </div>
      {reading && <p className="text-sm">Reading spreadsheet…</p>}
      {file && (
        <>
          <p className="text-sm">
            {file.name} · {file.rows.length} rows · {file.rows.reduce((sum, r) => sum + r.quantity, 0)} pieces ·{" "}
            {invalid.length} invalid
          </p>
          {invalid.length > 0 && (
            <div role="alert" className="text-sm text-destructive max-h-40 overflow-auto">
              {invalid.map((r) => (
                <p key={r.rowNumber}>
                  Excel row {r.rowNumber}: {r.errors.join("; ")}
                </p>
              ))}
            </div>
          )}
          <PreviewRows file={file} />
          {file.rows.length > 50 && <p className="text-xs">Showing first 50 rows. All valid rows will be imported.</p>}
          <div className="flex gap-2">
            <Button
              disabled={busy || invalid.length > 0}
              onClick={() =>
                update.mutate({
                  kind: "append",
                  source: "excel",
                  fileDigest: file.digest,
                  lines: file.rows.map(excelLine),
                })
              }
            >
              Append {file.rows.length} rows
            </Button>
            <Button variant="outline" disabled={editLocked} onClick={() => setFile(null)}>
              Clear file
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
function PreviewRows({ file }: { file: NonNullable<SackContentsView["file"]> }) {
  return (
    <div className="max-h-48 overflow-auto">
      <MobileCardsTable className="w-full text-sm text-left">
        <thead>
          <tr>
            <th>Excel row</th>
            <th>Item</th>
            <th>Qty</th>
            <th>Price</th>
          </tr>
        </thead>
        <tbody>
          {file.rows.slice(0, 50).map((r) => (
            <tr key={r.rowNumber} className="border-b">
              <td>{r.rowNumber}</td>
              <td>{r.name}</td>
              <td>{r.quantity}</td>
              <td>{r.sellingPrice}</td>
            </tr>
          ))}
        </tbody>
      </MobileCardsTable>
    </div>
  );
}
export function SavedContents({ view }: { view: SackContentsView }) {
  const { search, setSearch, setPage, filtered, pageIndex } = view;
  return (
    <div className="space-y-2">
      <h5 className="font-medium">Saved items</h5>
      <Input
        placeholder="Search saved items"
        value={search}
        onChange={(e) => {
          setSearch(e.target.value);
          setPage(0);
        }}
      />
      <div className="overflow-x-auto">
        <MobileCardsTable className="w-full text-left text-sm">
          <thead>
            <tr className="border-b">
              <th className="p-2">Item</th>
              <th>Category</th>
              <th>Size / color</th>
              <th>Qty</th>
              <th>Selling price</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.slice(pageIndex * 50, pageIndex * 50 + 50).map((r) => (
              <SavedRow key={r.rowNumber} view={view} r={r} />
            ))}
          </tbody>
        </MobileCardsTable>
      </div>
      {!filtered.length && <p className="text-sm text-muted-foreground">No matching items.</p>}
      <div className="flex items-center gap-2 text-sm">
        <Button size="sm" variant="outline" disabled={pageIndex === 0} onClick={() => setPage(pageIndex - 1)}>
          Previous
        </Button>
        <span>
          Page {pageIndex + 1} of {Math.max(1, Math.ceil(filtered.length / 50))}
        </span>
        <Button
          size="sm"
          variant="outline"
          disabled={(pageIndex + 1) * 50 >= filtered.length}
          onClick={() => setPage(pageIndex + 1)}
        >
          Next
        </Button>
      </div>
    </div>
  );
}
function SavedRow({ view, r }: { view: SackContentsView; r: SackItem }) {
  const { busy, setEdit, setEditVersion, record, setForm, reviewIsCurrent, update } = view;
  return (
    <tr className="border-b">
      <td className="p-2">
        {r.name}
        <span className="block text-xs text-muted-foreground">
          #{r.rowNumber} · {r.brand}
        </span>
      </td>
      <td>{r.category}</td>
      <td>
        {r.size} / {r.color}
      </td>
      <td>{r.quantity}</td>
      <td>{r.sellingPrice}</td>
      <td className="whitespace-nowrap">
        <Button
          size="sm"
          variant="ghost"
          disabled={busy}
          onClick={() => {
            setEdit(r.rowNumber);
            setEditVersion(record.version);
            setForm({
              name: r.name,
              category: r.category,
              brand: r.brand,
              size: r.size,
              color: r.color,
              sku: r.sku,
              barcode: r.barcode,
              imageUrls: [...r.imageUrls],
              quantity: String(r.quantity),
              sellingPrice: String(r.sellingPrice),
              description: r.description ?? "",
            });
          }}
        >
          Edit
        </Button>
        <Button
          size="sm"
          variant="ghost"
          disabled={busy}
          onClick={async () => {
            if (
              (await confirmAction({
                title: "Remove this item from the sack?",
                description: "Only the saved contents change. The sack cost stays the same.",
                confirmText: "Remove item",
                tone: "warning",
              })) &&
              reviewIsCurrent()
            )
              update.mutate({ kind: "remove", rowNumber: r.rowNumber });
          }}
        >
          Remove
        </Button>
      </td>
    </tr>
  );
}
