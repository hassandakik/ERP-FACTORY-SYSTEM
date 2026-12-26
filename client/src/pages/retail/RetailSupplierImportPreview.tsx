import { ErrorText } from "@/components/error-help/ErrorText";
import { downloadBlob } from "@/lib/downloadBlob";
import { useMemo } from "react";
import { AlertTriangle, Package } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import type { Location } from "./retailInventoryTypes";
import type { RetailSupplierImportRow, summarizeRetailSupplierImport } from "./retailSupplierImportDraft";
import { catalogLabels, type CatalogPreview, type SupplierOption } from "./retailSupplierImportTypes";
import { formatNumber } from "@/lib/format/numbers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog, retailText } from "@/i18n/catalog/retail";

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

type ImportSummary = ReturnType<typeof summarizeRetailSupplierImport>;

/** Download every row that needs correcting as a spreadsheet-safe CSV. */
function downloadImportErrors(issueRows: Array<{ row: RetailSupplierImportRow; issues: string[] }>) {
  const csvCell = (value: string | number) => {
    const raw = String(value).replace(/[\r\n]+/g, " ");
    // Do not allow supplier-controlled product names to execute spreadsheet
    // formulas when the diagnostic CSV is opened in Excel.
    const safe = /^[\s]*[=+\-@]/.test(raw) ? `'${raw}` : raw;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const csv = [
    [
      retailText("retail.excelRow2"),
      retailText("retail.itemName"),
      retailText("retail.brand"),
      retailText("retail.problems"),
    ]
      .map(csvCell)
      .join(","),
    ...issueRows.map(({ row, issues }) =>
      [row.rowNumber, row.name, row.brand, issues.join("; ")].map(csvCell).join(",")
    ),
  ].join("\r\n");
  downloadBlob(new Blob([csv], { type: "text/csv;charset=utf-8" }), "retail_supplier_import_errors.csv");
}

function ImportSummaryBadges({ summary, currency }: { summary: ImportSummary; currency: string }) {
  const { tNode } = useModuleTranslation(retailCatalog);
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <span className="rounded-md border px-2 py-1">
        <Package className="me-1 inline h-4 w-4" />
        {tNode("retail.retailSupplierImportPreview.lines", { totalRows: summary.totalRows })}
      </span>
      <span className="rounded-md border px-2 py-1">
        {tNode("retail.retailSupplierImportPreview.valid", { validRows: summary.validRows })}
      </span>
      <span className="rounded-md border px-2 py-1">
        {tNode("retail.retailSupplierImportPreview.validUnits", { totalUnits: summary.totalUnits })}
      </span>
      <span className="rounded-md border px-2 py-1">
        {tNode("retail.retailSupplierImportPreview.estimatedCostValidLines", {
          currency,
          totalCost: formatNumber(summary.totalCost, { minimumFractionDigits: 2, maximumFractionDigits: 4 }),
        })}
      </span>
      {summary.invalidRows > 0 && (
        <span className="text-destructive">
          <AlertTriangle className="me-1 inline h-4 w-4" />
          {tNode("retail.retailSupplierImportPreview.invalidLines", { invalidRows: summary.invalidRows })}
        </span>
      )}
    </div>
  );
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
  const { t, tNode } = useModuleTranslation(retailCatalog);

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
  const renderNode = () => (
    <p className="text-xs text-muted-foreground">
      {tNode("retail.retailSupplierImportPreview.supplierLocationDate", {
        legalName: knownSupplier?.legalName || knownSupplier?.name || "not selected",
        name: knownLocation?.name || "not selected",
        invoiceDate: invoiceDate || "not selected",
      })}
      {purchaseRecorded ? t("retail.thisPurchaseHasBeen") : t("retail.thisIsAPreview")}
    </p>
  );
  return (
    <div className="space-y-3">
      <ImportSummaryBadges summary={summary} currency={currency} />
      {rows.some((row) => row.mainImage || row.extraImages.length > 0) && (
        <p className="text-xs text-muted-foreground">
          {t("retail.retailSupplierImportPreview.imageColumnsInThisSpreadsheetAre")}
        </p>
      )}
      {catalogChecking && (
        <p className="text-xs text-muted-foreground">
          {t("retail.retailSupplierImportPreview.checkingProductVariantIdentitiesAgainstThis")}
        </p>
      )}
      {!purchaseRecorded && !catalogChecking && !summary.invalidRows && (
        <Button type="button" size="sm" variant="outline" onClick={onRecheckCatalog}>
          {t("retail.retailSupplierImportPreview.recheckCatalog")}
        </Button>
      )}
      {catalogFailed && (
        <ErrorText role="alert" className="text-xs text-destructive">
          {t("retail.retailSupplierImportPreview.catalogCheckFailedSupplierImportCannot")}
        </ErrorText>
      )}
      {catalogPreview && <CatalogChangesSummary catalogPreview={catalogPreview} />}
      {renderNode()}
      {issueRows.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-destructive">
            {tNode("retail.retailSupplierImportPreview.rowsNeedCorrections", { count: issueRows.length })}
          </span>
          <Button type="button" size="sm" variant="outline" onClick={onToggleProblemsOnly}>
            {showProblemsOnly ? t("retail.showAllRows") : t("retail.showOnlyErrorRows")}
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={() => downloadImportErrors(issueRows)}>
            {t("retail.retailSupplierImportPreview.downloadAllErrorsCsv")}
          </Button>
        </div>
      )}
      <DataTable
        className="text-xs"
        minimumWidth="900px"
        maxHeight="18rem"
        columns={[
          { id: "row", header: t("retail.row"), cell: (row) => row.rowNumber },
          {
            id: "item",
            header: t("retail.itemBrand"),
            cell: (row) => (
              <>
                <strong>{row.name || "—"}</strong>
                <div>{row.brand}</div>
              </>
            ),
          },
          { id: "category", header: t("retail.category"), cell: (row) => row.category || "—" },
          {
            id: "variant",
            header: t("retail.variant"),
            cell: (row) => `${row.color} / ${row.size || t("retail.standard")}`,
          },
          { id: "qty", header: t("retail.qty"), cell: (row) => row.quantity },
          { id: "cost", header: t("retail.unitCost"), cell: (row) => row.costPrice.toFixed(2) },
          { id: "sell", header: t("retail.sellPrice"), cell: (row) => row.sellingPrice.toFixed(2) },
          {
            id: "barcode",
            header: t("retail.barcode"),
            cell: (row) => (
              <>
                {barcodeByRow.get(row.rowNumber)?.barcode || row.barcode || t("retail.generateAtConfirmation")}
                {barcodeByRow.get(row.rowNumber) && (
                  <div className="text-muted-foreground">
                    {barcodeByRow.get(row.rowNumber)?.action === "reuse"
                      ? t("retail.existingUnchanged")
                      : barcodeByRow.get(row.rowNumber)?.action === "supplier"
                        ? t("retail.supplierCode")
                        : barcodeByRow.get(row.rowNumber)?.action === "conflict"
                          ? t("retail.barcodeConflict")
                          : t("retail.newEan13Not")}
                  </div>
                )}
              </>
            ),
          },
          {
            id: "validation",
            header: t("retail.catalogValidation"),
            phone: "wide",
            cell: (row) => (
              <>
                {row.errors.length || catalogByRow.get(row.rowNumber)?.status === "conflict" ? (
                  <span className="text-destructive">
                    {[
                      ...row.errors,
                      ...(catalogByRow.get(row.rowNumber)?.status === "conflict"
                        ? (catalogByRow.get(row.rowNumber)?.messages ?? [])
                        : []),
                    ].join("; ")}
                  </span>
                ) : (
                  <span className="text-success-soft-foreground">
                    {(() => {
                      const catalogRow = catalogByRow.get(row.rowNumber);
                      return catalogRow ? catalogLabels[catalogRow.status] : t("retail.localValidationPassed");
                    })()}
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
          {tNode("retail.retailSupplierImportPreview.displayingFirst100Of", { count: previewRows.length })}{" "}
          {showProblemsOnly ? t("retail.problem") : t("retail.total")}{" "}
          {t("retail.retailSupplierImportPreview.rowsAllRowsWereCheckedDownload")}
        </p>
      )}
    </div>
  );
}

function CatalogChangesSummary({ catalogPreview }: { catalogPreview: CatalogPreview }) {
  const { tNode, t } = useModuleTranslation(retailCatalog);
  return (
    <div className="space-y-1">
      <p className="text-xs font-medium">
        {tNode("retail.retailSupplierImportPreview.catalogNewStylesNewVariantsExisting", {
          newProducts: catalogPreview.summary.newProducts,
          newVariants: catalogPreview.summary.newVariants,
          existingVariants: catalogPreview.summary.existingVariants,
          conflicts: catalogPreview.summary.conflicts,
        })}
      </p>
      <p className="text-xs text-muted-foreground">
        {t("retail.retailSupplierImportPreview.barcodes")}{" "}
        {catalogPreview.barcodePlans.filter((plan) => plan.action === "reuse").length}{" "}
        {t("retail.retailSupplierImportPreview.existingRetained")}{" "}
        {catalogPreview.barcodePlans.filter((plan) => plan.action === "supplier").length}{" "}
        {t("retail.retailSupplierImportPreview.supplierCodesKept")}{" "}
        {catalogPreview.barcodePlans.filter((plan) => plan.action === "generate").length}{" "}
        {t("retail.retailSupplierImportPreview.toGenerateOnConfirmation")}
      </p>
    </div>
  );
}
