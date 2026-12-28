// Extracted from ./SpContainerDetailView.tsx
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { ViewUsd, ViewUsdText } from "@/components/ViewUsd";
import type { SpContainerDetail } from "@/pages/containers/types";
import { formatNumber } from "@/lib/format/numbers";
import { useErpPhoneLayout } from "@/hooks/use-erp-phone-layout";
import { useCompany } from "@/contexts/CompanyContext";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { FilterNoMatchesMessage } from "@/pages/stock-ledger/columnFilterParts";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import {
  containerDetailPageCatalog,
  ContainerDetailPageMessage,
  containerDetailPageText,
} from "@/i18n/catalog/container-detail-page";
import { sumRows } from "@/lib/sumRows";

type SpLine = SpContainerDetail["lines"][number];

/*
 * /containers/:id for a Supplier Partner container reads /api/sp/containers/:id,
 * which returns every line of the SP company's container. Rate and Total are
 * cost columns and are not facets; the invoice header keeps the full total.
 */
const spLineColumns = defineLoadedTableColumns(
  ["item", "qty"] as const,
  {
    get item() {
      return containerDetailPageText("container-detail-page.itemName");
    },
    get qty() {
      return containerDetailPageText("container-detail-page.qty");
    },
  },
  { item: "text", qty: "number" },
  {
    item: (line: SpLine) => (line.description || line.articleCode || "").trim() || null,
    qty: (line: SpLine) => {
      const qty = parseFloat(line.qty ?? "");
      return Number.isFinite(qty) ? String(qty) : null;
    },
  }
);

const QTY_COLUMN: DataTableColumn<SpLine> = {
  id: "qty",
  header: <ContainerDetailPageMessage k="container-detail-page.qty" />,
  align: "end",
  className: "tabular-nums",
  cell: (line) => formatNumber(parseFloat(line.qty ?? "0"), { maximumFractionDigits: 3 }),
  total: (rows) =>
    formatNumber(
      sumRows(rows, (line) => line.qty),
      { maximumFractionDigits: 3 }
    ),
};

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
    t("container-detail-page.containerItemColumnFilters")
  );
  const isPhone = useErpPhoneLayout();
  const lineRate = (line: SpLine) => parseFloat(line.unitRateUsd ?? "0") * discountFactor;
  const lineTotal = (line: SpLine) => parseFloat(line.qty ?? "0") * lineRate(line);
  return (
    <div className="space-y-2">
      {isPhone ? rules.cardControls : rules.filterNote}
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
        <DataTable
          rows={rules.filteredRows}
          rowKey={(line) => line.id}
          rowProps={(line) => ({ "data-testid": "row-sp-line-" + line.id })}
          emptyMessage={rules.noMatches ? <FilterNoMatchesMessage /> : t("container-detail-page.noLineItems")}
          columns={[
            {
              id: "itemName",
              header: t("container-detail-page.itemName"),
              headerMenu: rules.render("item", "desktop"),
              className: (line) => (lineTotal(line) < 0 ? "text-destructive-soft-foreground font-medium" : ""),
              cell: (line) => line.description || line.articleCode,
            },
            { ...QTY_COLUMN, headerMenu: rules.render("qty", "desktop") },
            {
              id: "rate",
              header: t("container-detail-page.rate"),
              align: "end",
              className: (line) => "tabular-nums " + (lineRate(line) < 0 ? "text-destructive-soft-foreground" : ""),
              cell: (line) => <ViewUsd value={lineRate(line)} precision={4} />,
            },
            {
              id: "total",
              header: t("container-detail-page.total"),
              align: "end",
              className: (line) =>
                "tabular-nums font-semibold " + (lineTotal(line) < 0 ? "text-destructive-soft-foreground" : ""),
              cell: (line) => <ViewUsd value={lineTotal(line)} />,
              total: (rows) => <ViewUsd value={sumRows(rows, (line) => lineTotal(line))} />,
            },
          ]}
        />
      </div>
    </div>
  );
}
