import { Badge } from "@/components/ui/badge";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockItemsCatalog, type StockItemsMessageKey } from "@/i18n/catalog/stock-items";
import { type PreviewStatus, type PreviewRow } from "./StockNameUpdateImport";

function stockRenameStatusBadge(status: PreviewStatus, t: (key: StockItemsMessageKey) => string) {
  if (status === "ready") return <Badge>{t("stock.rename.ready")}</Badge>;
  if (status === "unchanged") return <Badge variant="secondary">{t("stock.rename.unchanged")}</Badge>;
  if (status === "not_found") return <Badge variant="secondary">{t("stock.rename.missingCode")}</Badge>;
  if (status === "duplicate") return <Badge variant="destructive">{t("stock.rename.duplicateCode")}</Badge>;
  return <Badge variant="destructive">{t("stock.rename.invalid")}</Badge>;
}

export function StockRenamePreview({
  rows,
  ready,
  unchangedCount,
  notFoundCount,
  blockingProblemCount,
}: {
  rows: PreviewRow[];
  ready: number;
  unchangedCount: number;
  notFoundCount: number;
  blockingProblemCount: number;
}) {
  const { t, tNode } = useModuleTranslation(stockItemsCatalog);
  return (
    <>
      <div className="flex flex-wrap gap-2 text-xs">
        <Badge variant="secondary">{tNode("stock.rename.rows", { count: rows.length })}</Badge>
        <Badge variant="secondary">{tNode("stock.rename.changes", { count: ready })}</Badge>
        <Badge variant="secondary">{tNode("stock.rename.unchanged2", { unchangedCount })}</Badge>
        {notFoundCount > 0 && (
          <Badge variant="secondary">{tNode("stock.rename.ignoredNotFound", { notFoundCount })}</Badge>
        )}
        {blockingProblemCount > 0 && (
          <Badge variant="destructive">{tNode("stock.rename.needAttention", { blockingProblemCount })}</Badge>
        )}
      </div>

      <div className="max-h-72 overflow-auto rounded-md border">
        <MobileCardsTable className="w-full text-sm">
          <thead className="sticky top-0 bg-muted">
            <tr className="border-b">
              <th className="p-2 text-start">{t("stock.rename.code")}</th>
              <th className="p-2 text-start">{t("stock.rename.currentName")}</th>
              <th className="p-2 text-start">{t("stock.rename.newName")}</th>
              <th className="p-2 text-start">{t("stock.rename.status")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, 150).map((row) => (
              <tr key={`${row.rowNumber}-${row.code}`} className="border-b last:border-b-0">
                <td className="p-2 font-mono">{row.code || "—"}</td>
                <td className="p-2">{row.currentName || "—"}</td>
                <td className="p-2 font-medium">{row.newName || "—"}</td>
                <td className="p-2">{stockRenameStatusBadge(row.status, t)}</td>
              </tr>
            ))}
          </tbody>
        </MobileCardsTable>
        {rows.length > 150 && (
          <div className="border-t p-2 text-center text-xs text-muted-foreground">
            {tNode("stock.rename.showLimit", { count: rows.length })}
          </div>
        )}
      </div>
    </>
  );
}
