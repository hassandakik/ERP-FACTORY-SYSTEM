import { DataTable } from "@/components/ui/data-table";
import {
  useFactoryArabicTranslationActionsState,
  type TranslationPreviewRow,
} from "./useFactoryArabicTranslationActionsState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { productNamesCatalog } from "@/i18n/catalog/product-names";

function CodeList({ label, values }: { label: string; values: string[] }) {
  const { t } = useModuleTranslation(productNamesCatalog);
  if (values.length === 0) return null;
  const displayed = values.slice(0, 20);
  return (
    <div className="rounded-md border border-destructive/30 bg-destructive/5 p-2">
      <p className="font-medium text-destructive">
        {label} ({values.length})
      </p>
      <p className="mt-1 wrap-break-word font-mono text-xs">
        {displayed.join(", ")}
        {values.length > displayed.length
          ? ` ${t("product-names.more", { value: String(values.length - displayed.length) })}`
          : ""}
      </p>
    </div>
  );
}

function RejectedRowsTable({ rows }: { rows: TranslationPreviewRow[] }) {
  const { t } = useModuleTranslation(productNamesCatalog);
  return (
    <DataTable
      mobileLayout="scroll"
      rows={rows.slice(0, 50)}
      rowKey={(row) => `${row.rowNumber}-${row.articleCode}`}
      rowProps={() => ({ className: "border-b last:border-0" })}
      className={"w-full text-xs"}
      columns={[
        {
          id: "row",
          header: t("product-names.row"),
          className: "p-2",
          headerClassName: "p-2",
          cell: (row) => row.rowNumber,
        },
        {
          id: "articleCode",
          header: t("product-names.articleCode"),
          className: "p-2 font-mono",
          headerClassName: "p-2",
          cell: (row) => row.articleCode || "—",
        },
        {
          id: "status",
          header: t("product-names.status"),
          className: "p-2",
          headerClassName: "p-2",
          cell: (row) => row.status,
        },
        {
          id: "reason",
          header: t("product-names.reason"),
          className: "p-2",
          headerClassName: "p-2",
          cell: (row) => row.reasons.join("; "),
        },
      ]}
    />
  );
}

/** What the workbook would change, and the rows that are refused. */
export function ImportPreview({
  preview,
  rejectedRows,
}: Pick<ReturnType<typeof useFactoryArabicTranslationActionsState>, "preview"> & {
  rejectedRows: TranslationPreviewRow[] | undefined;
}) {
  const { t, tNode } = useModuleTranslation(productNamesCatalog);
  if (!preview) return null;
  return (
    <div className="space-y-3 rounded-md border p-4 text-sm" data-testid="arabic-import-preview">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <span>{tNode("product-names.totalRows", { totalRows: preview.totalRows })}</span>
        <span>{tNode("product-names.matchedProducts", { matchedProducts: preview.matchedProducts })}</span>
        <span>{tNode("product-names.rowsApply", { rowsToApply: preview.rowsToApply })}</span>
        <span>{tNode("product-names.unchangedRows", { unchangedRows: preview.unchangedRows })}</span>
        <span>{tNode("product-names.productsUpdate", { productsToUpdate: preview.productsToUpdate })}</span>
        <span>{tNode("product-names.categoriesUpdate", { categoriesToUpdate: preview.categoriesToUpdate })}</span>
        <span>{tNode("product-names.unknownCodes", { count: preview.unknownArticleCodes.length })}</span>
        <span>
          {tNode("product-names.invalidRows", {
            blankOrInvalidArabicNames: preview.blankOrInvalidArabicNames,
          })}
        </span>
      </div>

      <CodeList label={t("product-names.unknownArticleCodes")} values={preview.unknownArticleCodes} />
      <CodeList label={t("product-names.duplicateArticle")} values={preview.duplicateArticleCodes} />
      <CodeList label={t("product-names.ambiguousArticle")} values={preview.ambiguousArticleCodes} />

      {preview.categoryConflicts > 0 && (
        <p className="rounded-md border border-destructive/30 bg-destructive/5 p-2 font-medium text-destructive">
          {tNode("product-names.categories", {
            count: Number(preview.categoryConflicts),
            categoryConflicts: preview.categoryConflicts,
          })}
        </p>
      )}

      {preview.blocked && <p className="font-medium text-destructive">{t("product-names.applyBlockedUntil")}</p>}

      {rejectedRows && rejectedRows.length > 0 && (
        <div className="max-h-44 overflow-auto rounded-md border">
          <RejectedRowsTable rows={rejectedRows} />
        </div>
      )}
    </div>
  );
}
