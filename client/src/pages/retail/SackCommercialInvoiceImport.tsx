import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { buildSackInvoiceBatch, parseSackCommercialInvoice, validSackInvoiceBatch } from "./retailSackCommercialInvoice";
import type { SackManagementModel } from "./useSackManagement";

const usd = (value: number) => "USD " + value.toFixed(2);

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
  function editSack(index: number, field: "sackReference" | "name", value: string) {
    setInvoiceBatch((previous) => previous && ({
      ...previous,
      sacks: previous.sacks.map((sack, i) => i === index ? { ...sack, [field]: value } : sack),
    }));
  }
  const invoice = invoiceBatch?.invoice;
  return (
    <section className="space-y-2 rounded-md border p-3">
      <h4 className="font-medium">Import commercial invoice by sack</h4>
      <p className="text-sm text-muted-foreground">
        Every quantity on the invoice becomes a separate physical sack. Each sack has its own barcode,
        name and allocated cost. Add its actual retail pieces after saving.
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
        {invoiceBatch && <Button variant="outline" disabled={disabled} onClick={() => setInvoiceBatch(null)}>Clear invoice</Button>}
      </div>
      {reading && <p>Reading invoice…</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {invoice && invoiceBatch && (
        <>
          <p className="text-sm font-medium">{invoice.reference} · {invoice.date} · {invoiceBatch.sacks.length} separate sacks</p>
          <p className="text-sm">
            Goods {usd(invoice.subtotal)} · Charges {usd(invoice.charges)} · Total <strong>{usd(invoice.total)}</strong>
          </p>
          {source === "factory" ? (
            <p className="text-sm text-muted-foreground">
              For Factory invoices, find and reserve each physical bale by its actual barcode below.
              The verified Factory cost is authoritative. Do not book the same invoice again as an external purchase.
            </p>
          ) : (
            <>
              <div className="max-h-80 overflow-auto rounded border">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-background">
                    <tr>
                      <th className="p-2 text-start">#</th>
                      <th className="p-2 text-start">Sack barcode</th>
                      <th className="p-2 text-start">Sack item name</th>
                      <th className="p-2 text-start">Article</th>
                      <th className="p-2 text-end">Landed cost</th>
                    </tr>
                  </thead>
                  <tbody>
                    {invoiceBatch.sacks.map((sack, index) => (
                      <tr key={index} className="border-t">
                        <td className="p-2">{index + 1}</td>
                        <td className="p-1">
                          <Input aria-label={"Barcode for sack " + (index + 1)} value={sack.sackReference} maxLength={100} disabled={disabled} onChange={(event) => editSack(index, "sackReference", event.currentTarget.value)} />
                        </td>
                        <td className="p-1">
                          <Input aria-label={"Name for sack " + (index + 1)} value={sack.name} maxLength={240} disabled={disabled} onChange={(event) => editSack(index, "name", event.currentTarget.value)} />
                        </td>
                        <td className="p-2">{sack.articleCode}</td>
                        <td className="p-2 whitespace-nowrap text-end">{usd(sack.allocatedCents / 100)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!validSackInvoiceBatch(invoiceBatch) && <p role="alert" className="text-sm text-destructive">Enter a valid name and a unique barcode for each sack.</p>}
              <p className="text-sm text-muted-foreground">
                Edit the generated barcodes to match your physical sacks if needed. Additional charges are allocated by goods value.
                Importing posts the supplier payable and pending inventory immediately. No products are added until you enter and submit the actual contents.
              </p>
            </>
          )}
        </>
      )}
    </section>
  );
}
