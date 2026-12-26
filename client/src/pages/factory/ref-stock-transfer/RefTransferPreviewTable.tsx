import { Button } from "@/components/ui/button";
import type { ExportRows, RefTransferPreview } from "./refTransferShared";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog, factoryStockText } from "@/i18n/catalog/factory-stock";

const lostColumns = () => [
  factoryStockText("factory-stock.lastKnownLocation"),
  factoryStockText("factory-stock.status"),
];

export function RefTransferPreviewTable({
  preview,
  invalidCount,
  busy,
  exportRows,
  onKeepValid,
  onConfirm,
}: {
  preview: RefTransferPreview;
  invalidCount: number;
  busy: boolean;
  exportRows: ExportRows;
  onKeepValid: () => void;
  onConfirm: () => void;
}) {
  const { t, tNode } = useModuleTranslation(factoryStockCatalog);
  const lost = preview.kind === "lost";
  const headings = [
    factoryStockText("factory-stock.refCode2"),
    factoryStockText("factory-stock.article"),
    factoryStockText("factory-stock.product"),
    factoryStockText("factory-stock.kg16"),
    ...(lost ? lostColumns() : []),
    factoryStockText("factory-stock.validation"),
  ];
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <strong>
          {tNode("factory-stock.readyRejected", { value: preview.rows.length - invalidCount, invalidCount })}
        </strong>
        <Button variant="outline" onClick={() => exportRows("REF-validation", preview.rows)}>
          {t("factory-stock.exportValidation")}
        </Button>
        {!!invalidCount && (
          <Button variant="outline" onClick={onKeepValid} disabled={busy}>
            {t("factory-stock.keepValidCodesOnly")}
          </Button>
        )}
        <Button disabled={busy || invalidCount > 0 || !preview.rows.length} onClick={onConfirm}>
          {lost ? t("factory-stock.confirmMarkAsLost") : t("factory-stock.confirmTransfer")}
        </Button>
      </div>
      <div className="max-h-80 overflow-auto rounded-md border">
        <MobileCardsTable className="w-full text-start text-sm">
          <thead className="sticky top-0 bg-muted">
            <tr>
              {headings.map((h) => (
                <th className="p-2" key={h}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <ReadySection preview={preview} lost={lost} />
        </MobileCardsTable>
      </div>
      {preview.rows.length > 500 && (
        <p className="text-sm text-muted-foreground">{t("factory-stock.showingTheFirst500")}</p>
      )}
    </section>
  );
}

function ReadySection({ preview, lost }: { preview: RefTransferPreview; lost: boolean }) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  return (
    <tbody>
      {preview.rows.slice(0, 500).map((row, i) => (
        <tr key={i} className="border-t">
          <td className="p-2">{row.reference}</td>
          <td className="p-2">{row.articleCode}</td>
          <td className="p-2">{row.productName}</td>
          <td className="p-2">{row.weightKg}</td>
          {lost && (
            <>
              <td className="p-2">{row.locationName}</td>
              <td className="p-2">{row.status}</td>
            </>
          )}
          <td className={"p-2 " + (row.error ? "text-destructive" : "text-success-soft-foreground")}>
            {row.error || t("factory-stock.ready")}
          </td>
        </tr>
      ))}
    </tbody>
  );
}
