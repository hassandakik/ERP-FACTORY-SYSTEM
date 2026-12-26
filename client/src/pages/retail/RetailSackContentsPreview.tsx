import { ErrorText } from "@/components/error-help/ErrorText";
import { DataTable } from "@/components/ui/data-table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { SackContentsView } from "./useSackContents";
import { downloadSupplierTemplate } from "./retailSupplierImportSpreadsheet";
import { confirmAction } from "@/components/ConfirmHost";
import { excelLine, type SackItem } from "./retailSackContentsForm";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";
import { voidAsync } from "@/lib/voidAsync";
export function SpreadsheetContents({ view }: { view: SackContentsView }) {
  const { t, tNode } = useModuleTranslation(retailCatalog);

  const { file, setFile, reading, invalid, busy, editLocked, update, readFile, setError } = view;
  return (
    <section className="space-y-2 rounded-md border p-3">
      <h5 className="font-medium">{t("retail.retailSackContentsPreview.importItemsFromExcel")}</h5>
      <p className="text-sm text-muted-foreground">
        {t("retail.retailSackContentsPreview.useTheExistingSupplierImportTemplate")}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          disabled={editLocked}
          onClick={() => void downloadSupplierTemplate().catch((e) => setError(String(e)))}
        >
          {t("retail.retailSackContentsPreview.downloadExistingTemplate")}
        </Button>
        <Input
          className="max-w-sm"
          type="file"
          accept=".xlsx,.csv"
          aria-label={t("retail.retailSackContentsPreview.importItemsFromExcel")}
          disabled={editLocked}
          onChange={(e) => {
            const input = e.target.files?.[0];
            e.target.value = "";
            if (input) void readFile(input);
          }}
        />
      </div>
      {reading && <p className="text-sm">{t("retail.retailSackContentsPreview.readingSpreadsheet")}</p>}
      {file && (
        <>
          <p className="text-sm">
            {tNode("retail.retailSackContentsPreview.rows", { name: file.name, count: file.rows.length })}{" "}
            {file.rows.reduce((sum, r) => sum + r.quantity, 0)}{" "}
            {tNode("retail.retailSackContentsPreview.piecesInvalid", { count: invalid.length })}
          </p>
          {invalid.length > 0 && <InvalidRows rows={invalid} />}
          <PreviewRows file={file} />
          {file.rows.length > 50 && (
            <p className="text-xs">{t("retail.retailSackContentsPreview.showingFirst50RowsAllValid")}</p>
          )}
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
              {tNode("retail.retailSackContentsPreview.appendRows", { count: file.rows.length })}
            </Button>
            <Button variant="outline" disabled={editLocked} onClick={() => setFile(null)}>
              {t("retail.retailSackContentsPreview.clearFile")}
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
function InvalidRows({ rows }: { rows: SackContentsView["invalid"] }) {
  const { tNode } = useModuleTranslation(retailCatalog);
  return (
    <ErrorText role="alert" className="text-sm text-destructive max-h-40 overflow-auto">
      {rows.map((r) => (
        <p key={r.rowNumber}>
          {tNode("retail.retailSackContentsPreview.excelRow", {
            rowNumber: r.rowNumber,
            errors: r.errors.join("; "),
          })}
        </p>
      ))}
    </ErrorText>
  );
}
function PreviewRows({ file }: { file: NonNullable<SackContentsView["file"]> }) {
  const { t } = useModuleTranslation(retailCatalog);
  return (
    <DataTable
      maxHeight="12rem"
      columns={[
        { id: "row", header: t("retail.excelRow"), value: (r) => r.rowNumber },
        { id: "item", header: t("retail.item"), value: (r) => r.name },
        { id: "qty", header: t("retail.qty"), value: (r) => r.quantity },
        { id: "price", header: t("retail.price"), value: (r) => r.sellingPrice },
      ]}
      rows={file.rows.slice(0, 50)}
      rowKey={(r) => r.rowNumber}
    />
  );
}
export function SavedContents({ view }: { view: SackContentsView }) {
  const { t, tNode } = useModuleTranslation(retailCatalog);

  const { search, setSearch, setPage, filtered, pageIndex } = view;
  return (
    <div className="space-y-2">
      <h5 className="font-medium">{t("retail.retailSackContentsPreview.savedItems")}</h5>
      <Input
        placeholder={t("retail.retailSackContentsPreview.searchSavedItems")}
        value={search}
        onChange={(e) => {
          setSearch(e.target.value);
          setPage(0);
        }}
      />
      <DataTable
        columns={[
          {
            id: "item",
            header: t("retail.item"),
            cell: (r) => (
              <>
                {r.name}
                <span className="block text-xs text-muted-foreground">
                  #{r.rowNumber} · {r.brand}
                </span>
              </>
            ),
          },
          { id: "category", header: t("retail.category"), value: (r) => r.category },
          { id: "sizeColor", header: t("retail.sizeColor"), cell: (r) => `${r.size} / ${r.color}` },
          { id: "qty", header: t("retail.qty"), value: (r) => r.quantity },
          { id: "price", header: t("retail.sellingPrice"), value: (r) => r.sellingPrice },
          {
            id: "actions",
            header: t("retail.actions"),
            phone: "actions",
            className: "whitespace-nowrap",
            cell: (r) => <SavedRowActions view={view} r={r} />,
          },
        ]}
        rows={filtered.slice(pageIndex * 50, pageIndex * 50 + 50)}
        rowKey={(r) => r.rowNumber}
        emptyMessage={t("retail.noMatchingItems")}
      />
      <div className="flex items-center gap-2 text-sm">
        <Button size="sm" variant="outline" disabled={pageIndex === 0} onClick={() => setPage(pageIndex - 1)}>
          {t("retail.retailSackContentsPreview.previous")}
        </Button>
        <span>
          {tNode("retail.retailSackContentsPreview.pageOf", {
            value: pageIndex + 1,
            max: Math.max(1, Math.ceil(filtered.length / 50)),
          })}
        </span>
        <Button
          size="sm"
          variant="outline"
          disabled={(pageIndex + 1) * 50 >= filtered.length}
          onClick={() => setPage(pageIndex + 1)}
        >
          {t("retail.retailSackContentsPreview.next")}
        </Button>
      </div>
    </div>
  );
}
function SavedRowActions({ view, r }: { view: SackContentsView; r: SackItem }) {
  const { t } = useModuleTranslation(retailCatalog);

  const { busy, setEdit, setEditVersion, record, setForm, reviewIsCurrent, update } = view;
  return (
    <>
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
        {t("retail.retailSackContentsPreview.edit")}
      </Button>
      <Button
        size="sm"
        variant="ghost"
        disabled={busy}
        onClick={voidAsync(async () => {
          if (
            (await confirmAction({
              title: t("retail.removeThisItemFrom"),
              description: t("retail.onlyTheSavedContents"),
              confirmText: t("retail.removeItem"),
              tone: "warning",
            })) &&
            reviewIsCurrent()
          )
            update.mutate({ kind: "remove", rowNumber: r.rowNumber });
        })}
      >
        {t("retail.retailSackContentsPreview.remove")}
      </Button>
    </>
  );
}
