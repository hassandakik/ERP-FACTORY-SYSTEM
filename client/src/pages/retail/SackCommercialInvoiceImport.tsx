import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { parseSackCommercialInvoice, type SackCommercialInvoice } from "./retailSackCommercialInvoice";
import type { SackManagementModel } from "./useSackManagement";

const usd = (value: number) => "USD " + value.toFixed(2);

export function SackCommercialInvoiceImport({ model }: { model: SackManagementModel }) {
  const [invoice, setInvoice] = useState<SackCommercialInvoice | null>(null);
  const [error, setError] = useState("");
  const [reading, setReading] = useState(false);
  const [combined, setCombined] = useState(false);
  const { disabled, source, external, setContentsBusy } = model;
  async function load(file: File) {
    setInvoice(null);
    setCombined(false);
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
      setInvoice(parseSackCommercialInvoice(rows));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setReading(false);
      setContentsBusy(false);
    }
  }

  return (
    <section className="space-y-2 rounded-md border p-3">
      <h4 className="font-medium">Import commercial invoice by sack</h4>
      <p className="text-sm text-muted-foreground">
        Load the invoice as a cost reference. Enter the physical sack barcode and name before saving the intake.
        Add the actual retail pieces to the saved sack manually or through the item spreadsheet.
      </p>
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
      {reading && <p>Reading invoice…</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {invoice && (
        <>
          <p className="text-sm font-medium">{invoice.reference} · {invoice.date} · {invoice.quantity} bales</p>
          <p className="text-sm">
            Goods {usd(invoice.subtotal)} · Charges {usd(invoice.charges)} · Total <strong>{usd(invoice.total)}</strong>
          </p>
          <div className="max-h-48 overflow-auto">
            <table className="w-full text-sm">
              <thead>
                <tr><th className="text-start">Article</th><th className="text-start">Product</th><th>Qty</th><th className="text-end">Price/bale</th></tr>
              </thead>
              <tbody>
                {invoice.lines.map((line, i) => (
                  <tr key={i}>
                    <td>{line.articleCode}</td><td>{line.name}</td><td className="text-center">{line.quantity}</td>
                    <td className="text-end">{usd(line.unitCost)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {source === "factory" ? (
            <p className="text-sm text-muted-foreground">
              For Factory invoices, find and reserve each physical bale by its actual barcode below.
              The verified Factory cost, including allocated charges, is authoritative. Do not book the same invoice again as an external purchase.
            </p>
          ) : (
            <>
              {invoice.quantity > 1 && (
                <label className="flex items-start gap-2 text-sm">
                  <input type="checkbox" checked={combined} disabled={disabled} onChange={(event) => setCombined(event.currentTarget.checked)} />
                  Treat all {invoice.quantity} bales as one combined sack with one barcode and one cost. For separately tracked Factory bales, use Factory Dispatch instead.
                </label>
              )}
              <Button
                variant="outline"
                disabled={disabled || (invoice.quantity > 1 && !combined)}
                onClick={() => external.applyInvoice(invoice)}
              >
                Use full invoice cost (USD) in draft
              </Button>
            </>
          )}
        </>
      )}
    </section>
  );
}
