import { ErrorText } from "@/components/error-help/ErrorText";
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
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailText, retailCatalog } from "@/i18n/catalog/retail";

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
  const { t } = useModuleTranslation(retailCatalog);
  const field =
    (key: SackField, label: string, maxLength: number) => (sack: SackInvoiceBatch["sacks"][number], index: number) => (
      <Input
        aria-label={retailText("retail.labelForSackNumber", { label, number: index + 1 })}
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
          {
            id: "barcode",
            header: t("retail.sackBarcode"),
            className: "p-1",
            cell: field("sackReference", "Barcode", 100),
          },
          { id: "name", header: t("retail.sackItemName"), className: "p-1", cell: field("name", "Name", 240) },
          { id: "article", header: t("retail.article"), value: (sack) => sack.articleCode },
          {
            id: "productionCost",
            header: t("retail.factoryCostCharges"),
            cell: (sack, index) => (
              <SackProductionCost
                index={index + 1}
                model={model}
                reference={model.invoiceBatch?.invoice.reference}
                date={model.invoiceBatch?.invoice.date ?? ""}
                article={sack.articleCode}
                barcode={sack.sackReference}
                totalCents={Math.round((model.invoiceBatch?.invoice.total ?? 0) * 100)}
                quantity={model.invoiceBatch?.invoice.quantity}
              />
            ),
          },
          {
            id: "cost",
            header: t("retail.invoiceLandedCost"),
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

function InvoiceSummary({ batch: { invoice, sacks } }: { batch: SackInvoiceBatch }) {
  const { tNode } = useModuleTranslation(retailCatalog);
  return (
    <>
      <p className="text-sm font-medium">
        {tNode("retail.invoiceImport.separateSacks", {
          reference: invoice.reference,
          date: invoice.date,
          count: sacks.length,
        })}
      </p>
      <p className="text-sm">
        {tNode("retail.invoiceImport.goodsChargesTotal", {
          usd: usd(invoice.subtotal),
          usd2: usd(invoice.charges),
        })}{" "}
        <strong>{usd(invoice.total)}</strong>
      </p>
    </>
  );
}

/** The slice of the sack management model the invoice import reads and updates. */
export type SackInvoiceImportModel = Pick<
  SackManagementModel,
  "disabled" | "source" | "invoiceBatch" | "setInvoiceBatch" | "setContentsBusy"
> &
  Partial<Pick<SackManagementModel, "companyId" | "companies">>;

export function SackCommercialInvoiceImport({ model }: { model: SackInvoiceImportModel }) {
  const { t } = useModuleTranslation(retailCatalog);

  const [error, setError] = useState("");
  const [reading, setReading] = useState(false);
  const { disabled, source, invoiceBatch, setInvoiceBatch, setContentsBusy } = model;
  async function load(file: File) {
    setInvoiceBatch(null);
    setError("");
    setReading(true);
    setContentsBusy(true);
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error(t("retail.invoiceMustBeLess"));
      const { read } = await import("@/lib/excelHelper");
      const workbook = await read(await file.arrayBuffer());
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      if (!sheet) throw new Error(t("retail.spreadsheetHasNoWorksheets"));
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
  return (
    <section className="space-y-2 rounded-md border p-3">
      <h4 className="font-medium">{t("retail.invoiceImport.title")}</h4>
      <p className="text-sm text-muted-foreground">{t("retail.invoiceImport.sackScope")}</p>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          type="file"
          accept=".xlsx"
          aria-label={t("retail.invoiceImport.title")}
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
            {t("retail.invoiceImport.clearInvoice")}
          </Button>
        )}
      </div>
      {reading && <p>{t("retail.invoiceImport.readingInvoice")}</p>}
      {error && (
        <ErrorText role="alert" className="text-sm text-destructive">
          {error}
        </ErrorText>
      )}
      {invoiceBatch && (
        <>
          <InvoiceSummary batch={invoiceBatch} />
          {source === "factory" ? (
            <p className="text-sm text-muted-foreground">{t("retail.invoiceImport.factoryScope")}</p>
          ) : (
            <>
              <SackInvoiceTable model={model} sacks={invoiceBatch.sacks} disabled={disabled} onEdit={editSack} />
              {!validSackInvoiceBatch(invoiceBatch) && (
                <ErrorText role="alert" className="text-sm text-destructive">
                  {t("retail.invoiceImport.validNames")}
                </ErrorText>
              )}
              <p className="text-sm text-muted-foreground">{t("retail.invoiceImport.editBarcodes")}</p>
            </>
          )}
        </>
      )}
    </section>
  );
}
