import { useState } from "react";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { Input } from "@/components/ui/input";
import {
  buildSackInvoiceBatch,
  parseSackCommercialInvoice,
  validSackInvoiceBatch,
} from "./retailSackCommercialInvoice";
import type { SackManagementModel } from "./useSackManagement";

const usd = (value: number) => "USD " + value.toFixed(2);

type InvoiceSack = NonNullable<SackManagementModel["invoiceBatch"]>["sacks"][number];
type SackField = "sackReference" | "name";

/** One editable row per physical sack: its barcode and name, article and allocated landed cost. */
function SackInvoiceTable({
  sacks,
  disabled,
  onEdit,
}: {
  sacks: readonly InvoiceSack[];
  disabled: boolean;
  onEdit: (index: number, field: SackField, value: string) => void;
}) {
  const editor = (field: SackField, label: string, maxLength: number) => (sack: InvoiceSack, index: number) => (
    <Input
      aria-label={`${label} for sack ${index + 1}`}
      value={sack[field]}
      maxLength={maxLength}
      disabled={disabled}
      onChange={(event) => onEdit(index, field, event.currentTarget.value)}
    />
  );
  return (
    <DataTable
      rows={sacks}
      rowKey={(_sack, index) => index}
      maxHeight="20rem"
      columns={[
        { id: "number", header: "#", cell: (_sack, index) => index + 1 },
        { id: "barcode", header: "Sack barcode", cell: editor("sackReference", "Barcode", 100) },
        { id: "name", header: "Sack item name", cell: editor("name", "Name", 240) },
        { id: "article", header: "Article", cell: (sack) => sack.articleCode },
        { id: "cost", header: "Landed cost", numeric: true, cell: (sack) => usd(sack.allocatedCents / 100) },
      ]}
    />
  );
}

export function SackCommercialInvoiceImport({ model }: { model: SackManagementModel }) {
  const [error, setError] = useState("");
  const [reading, setReading] = useState(false);
  const { disabled, source, invoiceBatch, setInvoiceBatch, setContentsBusy } = model;
  async function load(file: File) {
    setInvoiceBatch(null);
    setError("");
    setReading(true);
    setContentsBusy(true);
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error("Invoice must be less than 10 MB");
      const { read } = await import("@/lib/excelHelper");
      const workbook = await read(await file.arrayBuffer());
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      if (!sheet) throw new Error("Spreadsheet has no worksheets");
      const rows: unknown[][] = [];
      sheet.eachRow({ includeEmpty: true }, (row) => {
        rows.push(Array.from({ length: 9 }, (_, index) => row.getCell(index + 1).value));
      });
      setInvoiceBatch(buildSackInvoiceBatch(parseSackCommercialInvoice(rows)));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setReading(false);
      setContentsBusy(false);
    }
  }
  function editSack(index: number, field: SackField, value: string) {
    setInvoiceBatch(
      (previous) =>
        previous && {
          ...previous,
          sacks: previous.sacks.map((sack, i) => (i === index ? { ...sack, [field]: value } : sack)),
        }
    );
  }
  const invoice = invoiceBatch?.invoice;
  return (
    <section className="space-y-2 rounded-md border p-3">
      <h4 className="font-medium">Import commercial invoice by sack</h4>
      <p className="text-sm text-muted-foreground">
        Every quantity on the invoice becomes a separate physical sack. Each sack has its own barcode, name and
        allocated cost. Add its actual retail pieces after saving.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          type="file"
          accept=".xlsx"
          className="max-w-sm"
          disabled={disabled || reading}
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (file) void load(file);
          }}
        />
        {invoiceBatch && (
          <Button variant="outline" disabled={disabled} onClick={() => setInvoiceBatch(null)}>
            Clear invoice
          </Button>
        )}
      </div>
      {reading && <p>Reading invoice…</p>}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {invoice && invoiceBatch && (
        <>
          <p className="text-sm font-medium">
            {invoice.reference} · {invoice.date} · {invoiceBatch.sacks.length} separate sacks
          </p>
          <p className="text-sm">
            Goods {usd(invoice.subtotal)} · Charges {usd(invoice.charges)} · Total <strong>{usd(invoice.total)}</strong>
          </p>
          {source === "factory" ? (
            <p className="text-sm text-muted-foreground">
              For Factory invoices, find and reserve each physical bale by its actual barcode below. The verified
              Factory cost is authoritative. Do not book the same invoice again as an external purchase.
            </p>
          ) : (
            <>
              <SackInvoiceTable sacks={invoiceBatch.sacks} disabled={disabled} onEdit={editSack} />
              {!validSackInvoiceBatch(invoiceBatch) && (
                <p role="alert" className="text-sm text-destructive">
                  Enter a valid name and a unique barcode for each sack.
                </p>
              )}
              <p className="text-sm text-muted-foreground">
                Edit the generated barcodes to match your physical sacks if needed. Additional charges are allocated by
                goods value. Importing posts the supplier payable and pending inventory immediately. No products are
                added until you enter and submit the actual contents.
              </p>
            </>
          )}
        </>
      )}
    </section>
  );
}
