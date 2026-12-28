import { DataTable } from "@/components/ui/data-table";
import { StockReportColumnControls, useStockReportColumnMenus } from "@/pages/stock-ledger/stockReportColumnMenus";
import { spContainerInvoiceChargeLines } from "@shared/spContainerInvoiceCharges";
import { fmt2 } from "./useSpContainerDetailViewState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { containerDetailPageCatalog } from "@/i18n/catalog/container-detail-page";

export function SpInvoiceChargeTable({
  invoiceCharges,
  chargesTotal,
  scope,
}: {
  invoiceCharges: ReturnType<typeof spContainerInvoiceChargeLines>;
  chargesTotal: number;
  scope: string;
}) {
  const { t } = useModuleTranslation(containerDetailPageCatalog);
  const menus = useStockReportColumnMenus(
    invoiceCharges,
    [
      { id: "type", label: t("container-detail-page.miscType"), kind: "text", value: (row) => row.description },
      { id: "amount", label: t("container-detail-page.amount"), kind: "number", value: (row) => row.amountUsd },
    ],
    scope,
    "sp-extra-charges"
  );
  return (
    <div className="rounded-lg border bg-card overflow-hidden">
      <div className="bg-muted/40 px-4 py-3 text-sm font-semibold">{t("container-detail-page.extraCharges")}</div>
      <StockReportColumnControls menus={menus} phoneBreakpoint="sm" />
      <DataTable
        footerWhenEmpty
        rows={menus.filteredRows}
        rowKey={(charge) => charge.kind}
        emptyMessage={t("container-detail-page.noMatchingCharges")}
        columns={[
          {
            id: "miscType",
            header: t("container-detail-page.miscType"),
            headerMenu: menus.render("type", "desktop"),
            cell: (charge) => charge.description,
            footer: t("container-detail-page.totalCharges"),
          },
          {
            id: "amount",
            header: t("container-detail-page.amount"),
            headerMenu: menus.render("amount", "desktop"),
            align: "end",
            className: "tabular-nums",
            cell: (charge) => fmt2(charge.amountUsd),
            footer: fmt2(chargesTotal),
            footerClassName: "tabular-nums",
          },
        ]}
      />
    </div>
  );
}
