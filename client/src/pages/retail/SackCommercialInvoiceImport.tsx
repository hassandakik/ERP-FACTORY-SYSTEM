import { SackProductionCost } from "./SackProductionCost";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DataTable } from "@/components/ui/data-table";
import {
  buildSackInvoiceBatch,
  parseSackCommercialInvoice,
  validSackInvoiceBatch,
  type SackInvoiceBatch,
} from "./retailSackCommercialInvoice";
import type { SackManagementModel } from "./useSackManagement";

const usd = (value: number) => "USD " + value.toFixed(2);

type SackField = "sackReference" | "name";

/** Editable barcode and name per physical sack; cost and article come from the invoice. */
function SackInvoiceTable({
  model,
  sacks,
  disabled,
  onEdit,
}: {
  model: SackInvoiceImportModel;
  sacks: SackInvoiceBatch["sacks"];
  disabled: boolean;
  onEdit: (index: number, field: SackField, value: string) => void;
}) {
  const field =
    (key: SackField, label: string, maxLength: number) => (sack: SackInvoiceBatch["sacks"][number], index: number) => (
      <Input
        aria-label={label + " for sack " + (index + 1)}
        value={sack[key]}
        maxLength={maxLength}
        disabled={disabled}
        onChange={(event) => onEdit(index, key, event.currentTarget.value)}
      />
    );
  return (
    <div className="max-h-80 overflow-auto rounded border">
      <DataTable
        columns={[
          { id: "index", header: "#", cell: (_sack, index) => index + 1, width: "3rem" },
          { id: "barcode", header: "Sack barcode", className: "p-1", cell: field("sackReference", "Barcode", 100) },
          { id: "name", header: "Sack item name", className: "p-1", cell: field("name", "Name", 240) },
          { id: "article", header: "Article", value: (sack) => sack.articleCode },
          {
            id: "productionCost",
            header: "Factory cost + charges",
            cell: (sack, index) => <SackProductionCost index={index + 1} model={model} reference={model.invoiceBatch?.invoice.reference}
              date={model.invoiceBatch?.invoice.date ?? ""} article={sack.articleCode} barcode={sack.sackReference}
              totalCents={Math.round((model.invoiceBatch?.invoice.total ?? 0) * 100)}
              quantity={model.invoiceBatch?.invoice.quantity} />,
          },
          {
            id: "cost",
            header: "Invoice landed cost",
            numeric: true,
            value: (sack) => sack.allocatedCents,
            format: (cents) => usd(Number(cents) / 100),
          },
        ]}
        rows={sacks}
        rowKey={(_sack, index) => index}
      />
    </div>
  );
}

/** The slice of the sack management model the invoice import reads and updates. */
export type SackInvoiceImportModel = Pick<
  SackManagementModel,
  "disabled" | "source" | "invoiceBatch" | "setInvoiceBatch" | "setContentsBusy"
> & Partial<Pick<SackManagementModel, "companyId" | "companies">>;

export function SackCommercialInvoiceImport({ model }: { model: SackInvoiceImportModel }) {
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
              <SackInvoiceTable model={model} sacks={invoiceBatch.sacks} disabled={disabled} onEdit={editSack} />
              {!validSackInvoiceBatch(invoiceBatch) && (
                <p role="alert" className="text-sm text-destructive">
                  Enter a valid name and a unique barcode for each sack.
                </p>
              )}
              <p className="text-sm text-muted-foreground">
                Edit the generated barcodes to match your physical sacks if needed. Additional charges are split equally
                across physical sacks. Importing posts the supplier payable and pending inventory immediately. No products are
                added until you enter and submit the actual contents.
              </p>
            </>
          )}
        </>
      )}
    </section>
  );
}
