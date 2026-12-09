import { downloadBlob } from "@/lib/downloadBlob";
import { useMemo } from "react";
import { AlertTriangle, Package } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import type { Location } from "./retailInventoryTypes";
import type { RetailSupplierImportRow, summarizeRetailSupplierImport } from "./retailSupplierImportDraft";
import { catalogLabels, type CatalogPreview, type SupplierOption } from "./retailSupplierImportTypes";
import { formatNumber } from "@/lib/format/numbers";

interface RetailSupplierImportPreviewProps {
  rows: RetailSupplierImportRow[];
  summary: ReturnType<typeof summarizeRetailSupplierImport>;
  currency: string;
  catalogPreview: CatalogPreview | undefined;
  catalogChecking: boolean;
  catalogFailed: boolean;
  onRecheckCatalog: () => void;
  knownSupplier: SupplierOption | undefined;
  knownLocation: Location | undefined;
  invoiceDate: string;
  purchaseRecorded: boolean;
  showProblemsOnly: boolean;
  onToggleProblemsOnly: () => void;
}

/**
 * Validation summary, catalog reconciliation counts and the first-100-rows
 * preview table of the supplier stock import (split out of
 * RetailSupplierImportDialog.tsx). Purely presentational: the dialog owns the
 * rows, the catalog preview query.
 */
export function RetailSupplierImportPreview({
  rows,
  summary,
  currency,
  catalogPreview,
  catalogChecking,
  catalogFailed,
  onRecheckCatalog,
  knownSupplier,
  knownLocation,
  invoiceDate,
  purchaseRecorded,
  showProblemsOnly,
  onToggleProblemsOnly,
}: RetailSupplierImportPreviewProps) {
  const catalogByRow = useMemo(
    () => new Map((catalogPreview?.decisions ?? []).map((decision) => [decision.rowNumber, decision])),
    [catalogPreview]
  );
  const barcodeByRow = useMemo(
    () => new Map((catalogPreview?.barcodePlans ?? []).map((plan) => [plan.rowNumber, plan])),
    [catalogPreview]
  );
  const issueRows = useMemo(
    () =>
      rows
        .map((row) => {
          const issues = [
            ...row.errors,
            ...(catalogByRow.get(row.rowNumber)?.status === "conflict"
              ? (catalogByRow.get(row.rowNumber)?.messages ?? [])
              : []),
          ];
          return { row, issues };
        })
        .filter((entry) => entry.issues.length > 0),
    [rows, catalogByRow]
  );
  const previewRows = showProblemsOnly ? issueRows.map((entry) => entry.row) : rows;

  const downloadImportErrors = () => {
    const csvCell = (value: string | number) => {
      const raw = String(value).replace(/[\r\n]+/g, " ");
      // Do not allow supplier-controlled product names to execute spreadsheet
      // formulas when the diagnostic CSV is opened in Excel.
      const safe = /^[\s]*[=+\-@]/.test(raw) ? `'${raw}` : raw;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const csv = [
      ["Excel Row", "Item Name", "Brand", "Problems"].map(csvCell).join(","),
      ...issueRows.map(({ row, issues }) =>
        [row.rowNumber, row.name, row.brand, issues.join("; ")].map(csvCell).join(",")
      ),
    ].join("\r\n");
    downloadBlob(new Blob([csv], { type: "text/csv;charset=utf-8" }), "retail_supplier_import_errors.csv");
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="rounded-md border px-2 py-1">
          <Package className="mr-1 inline h-4 w-4" />
          {summary.totalRows} lines
        </span>
        <span className="rounded-md border px-2 py-1">{summary.validRows} valid</span>
        <span className="rounded-md border px-2 py-1">{summary.totalUnits} valid units</span>
        <span className="rounded-md border px-2 py-1">
          {currency}{" "}
          {formatNumber(summary.totalCost, { minimumFractionDigits: 2, maximumFractionDigits: 4 })}{" "}
          estimated cost (valid lines)
        </span>
        {summary.invalidRows > 0 && (
          <span className="text-destructive">
            <AlertTriangle className="mr-1 inline h-4 w-4" />
            {summary.invalidRows} invalid lines
          </span>
        )}
      </div>
      {rows.some((row) => row.mainImage || row.extraImages.length > 0) && (
        <p className="text-xs text-muted-foreground">Image columns in this spreadsheet are ignored.</p>
      )}
      {catalogChecking && (
        <p className="text-xs text-muted-foreground">
          Checking product / variant identities against this company's catalog…
        </p>
      )}
      {!purchaseRecorded && !catalogChecking && !summary.invalidRows && (
        <Button type="button" size="sm" variant="outline" onClick={onRecheckCatalog}>
          Recheck catalog
        </Button>
      )}
      {catalogFailed && (
        <p role="alert" className="text-xs text-destructive">
          Catalog check failed; supplier import cannot be confirmed without reconciling existing items.
        </p>
      )}
      {catalogPreview && (
        <div className="space-y-1">
          <p className="text-xs font-medium">
            Catalog: {catalogPreview.summary.newProducts} new styles · {catalogPreview.summary.newVariants} new variants
            · {catalogPreview.summary.existingVariants} existing variants · {catalogPreview.summary.conflicts} conflicts
          </p>
          <p className="text-xs text-muted-foreground">
            Barcodes: {catalogPreview.barcodePlans.filter((plan) => plan.action === "reuse").length} existing retained ·{" "}
            {catalogPreview.barcodePlans.filter((plan) => plan.action === "supplier").length} supplier codes kept ·{" "}
            {catalogPreview.barcodePlans.filter((plan) => plan.action === "generate").length} to generate on
            confirmation
          </p>
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        Supplier: {knownSupplier?.legalName || knownSupplier?.name || "not selected"} · Location:{" "}
        {knownLocation?.name || "not selected"} · Date:{" "}
        {invoiceDate || "not selected"}.
        {purchaseRecorded ? "This purchase has been recorded." : "This is a preview until you confirm the purchase."}
      </p>
      {issueRows.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-destructive">{issueRows.length} rows need corrections</span>
          <Button type="button" size="sm" variant="outline" onClick={onToggleProblemsOnly}>
            {showProblemsOnly ? "Show all rows" : "Show only error rows"}
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={downloadImportErrors}>
            Download all errors (CSV)
          </Button>
        </div>
      )}
      <DataTable
        className="text-xs"
        minimumWidth="900px"
        maxHeight="18rem"
        columns={[
          { id: "row", header: "Row", cell: (row) => row.rowNumber },
          {
            id: "item",
            header: "Item / Brand",
            cell: (row) => (
              <>
                <strong>{row.name || "—"}</strong>
                <div>{row.brand}</div>
              </>
            ),
          },
          { id: "category", header: "Category", cell: (row) => row.category || "—" },
          { id: "variant", header: "Variant", cell: (row) => `${row.color} / ${row.size || "Standard"}` },
          { id: "qty", header: "Qty", cell: (row) => row.quantity },
          { id: "cost", header: "Unit cost", cell: (row) => row.costPrice.toFixed(2) },
          { id: "sell", header: "Sell price", cell: (row) => row.sellingPrice.toFixed(2) },
          {
            id: "barcode",
            header: "Barcode",
            cell: (row) => (
              <>

          {barcodeByRow.get(row.rowNumber)?.barcode || row.barcode || "Generate at confirmation"}
          {barcodeByRow.get(row.rowNumber) && (
            <div className="text-muted-foreground">
              {barcodeByRow.get(row.rowNumber)?.action === "reuse"
                ? "Existing · unchanged"
                : barcodeByRow.get(row.rowNumber)?.action === "supplier"
                  ? "Supplier code"
                  : barcodeByRow.get(row.rowNumber)?.action === "conflict"
                    ? "Barcode conflict"
                    : "New EAN-13 (not reserved)"}
            </div>
          )}
              </>
            ),
          },
          {
            id: "validation",
            header: "Catalog / Validation",
            phone: "wide",
            cell: (row) => (
              <>

          {row.errors.length ||
          catalogByRow.get(row.rowNumber)?.status === "conflict" ? (
            <span className="text-destructive">
              {[
                ...row.errors,
                ...(catalogByRow.get(row.rowNumber)?.status === "conflict"
                  ? (catalogByRow.get(row.rowNumber)?.messages ?? [])
                  : []),
              ].join("; ")}
            </span>
          ) : (
            <span className="text-green-700 dark:text-green-400">
              {catalogByRow.get(row.rowNumber)
                ? catalogLabels[catalogByRow.get(row.rowNumber)!.status]
                : "Local validation passed"}
            </span>
          )}
          {catalogByRow.get(row.rowNumber)?.status !== "conflict" &&
            catalogByRow.get(row.rowNumber)?.messages.map((msg, index) => (
              <div key={index} className="text-muted-foreground">
                {msg}
              </div>
            ))}
              </>
            ),
          },
        ]}
        rows={previewRows.slice(0, 100)}
        rowKey={(row) => row.rowNumber}
        rowProps={() => ({ className: "align-top" })}
      />
      {previewRows.length > 100 && (
        <p className="text-xs text-muted-foreground">
          Displaying first 100 of {previewRows.length} {showProblemsOnly ? "problem" : "total"} rows; all rows were
          checked. Download errors for the complete list.
        </p>
      )}
    </div>
  );
}
