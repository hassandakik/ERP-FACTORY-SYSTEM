// Extracted from ./SpContainerDetailView.tsx
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ViewUsdCell, ViewUsdText } from "@/components/ViewUsd";
import type { SpContainerDetail } from "@/pages/containers/types";
import { formatNumber } from "@/lib/format/numbers";
import { useCompany } from "@/contexts/CompanyContext";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { NoMatches } from "@/pages/stock-ledger/columnFilterParts";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { containerDetailPageCatalog } from "@/i18n/catalog/container-detail-page";

type SpLine = SpContainerDetail["lines"][number];

/*
 * /containers/:id for a Supplier Partner container reads /api/sp/containers/:id,
 * which returns every line of the SP company's container. Rate and Total are
 * cost columns and are not facets; the invoice header keeps the full total.
 */
const spLineColumns = defineLoadedTableColumns(
  ["item", "qty"] as const,
  { item: "Item Name", qty: "Qty" },
  { item: "text", qty: "number" },
  {
    item: (line: SpLine) => (line.description || line.articleCode || "").trim() || null,
    qty: (line: SpLine) => {
      const qty = parseFloat(line.qty ?? "");
      return Number.isFinite(qty) ? String(qty) : null;
    },
  }
);

export function SpContainerDetailItemsTable({
  spc,
  baseCostAfterDiscount,
  discountFactor,
}: {
  spc: SpContainerDetail;
  baseCostAfterDiscount: number;
  discountFactor: number;
}) {
  const { t } = useModuleTranslation(containerDetailPageCatalog);
  const { selectedCompany } = useCompany();
  const rules = useToolbarColumnRules(
    spc.lines ?? [],
    spLineColumns,
    `sp-container-lines:${selectedCompany?.id ?? "none"}:${spc.id}`,
    "sp-container-lines",
    "Container item column filters"
  );
  return (
    <div className="space-y-2">
      {rules.controls}
      <div className="rounded-lg border bg-card overflow-hidden">
        <div className="flex justify-between bg-muted/40 px-4 py-3 text-sm font-semibold">
          <span>
            {spc.invoiceNumber}{" "}
            <span className="text-muted-foreground font-normal ms-2">
              {t("container-detail-page.invoiceCurrencyUsd")}
            </span>
          </span>
          <ViewUsdText className="tabular-nums" value={baseCostAfterDiscount} />
        </div>
        <Table mobileLayout="cards">
          <ItemNameTableHeader />
          <TableBody>
            {rules.filteredRows.map((line) => {
              const qty = parseFloat(line.qty ?? "0");
              const rate = parseFloat(line.unitRateUsd ?? "0") * discountFactor;
              const total = qty * rate;
              return (
                <TableRow key={line.id} data-testid={"row-sp-line-" + line.id}>
                  <TableCell className={total < 0 ? "text-destructive-soft-foreground font-medium" : ""}>
                    {line.description || line.articleCode}
                  </TableCell>
                  <TableCell className="text-end tabular-nums">
                    {formatNumber(qty, { maximumFractionDigits: 3 })}
                  </TableCell>
                  <ViewUsdCell
                    className={"text-end tabular-nums " + (rate < 0 ? "text-destructive-soft-foreground" : "")}
                    value={rate}
                    precision={4}
                  />
                  <ViewUsdCell
                    className={
                      "text-end tabular-nums font-semibold " + (total < 0 ? "text-destructive-soft-foreground" : "")
                    }
                    value={total}
                  />
                </TableRow>
              );
            })}
            {rules.noMatches && <NoMatches colSpan={4} />}
            {spc.lines.length === 0 && (
              <TableRow>
                <TableCell colSpan={4} className="text-center py-6 text-muted-foreground">
                  {t("container-detail-page.noLineItems")}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

function ItemNameTableHeader() {
  const { t } = useModuleTranslation(containerDetailPageCatalog);
  return (
    <TableHeader>
      <TableRow>
        <TableHead>{t("container-detail-page.itemName")}</TableHead>
        <TableHead className="text-end">{t("container-detail-page.qty")}</TableHead>
        <TableHead className="text-end">{t("container-detail-page.rate")}</TableHead>
        <TableHead className="text-end">{t("container-detail-page.total")}</TableHead>
      </TableRow>
    </TableHeader>
  );
}
