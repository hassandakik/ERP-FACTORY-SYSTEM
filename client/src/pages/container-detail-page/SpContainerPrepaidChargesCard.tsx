import { codeLabel } from "@/components/CodeLabel";
import { DataTable } from "@/components/ui/data-table";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { StockReportColumnControls, useStockReportColumnMenus } from "@/pages/stock-ledger/stockReportColumnMenus";
// Extracted from ./SpContainerDetailView.tsx
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { SpContainerDetail } from "@/pages/containers/types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { containerDetailPageCatalog } from "@/i18n/catalog/container-detail-page";
import { sumRows } from "@/lib/sumRows";

export function SpContainerPrepaidChargesCard({ spc }: { spc: SpContainerDetail }) {
  const { t } = useModuleTranslation(containerDetailPageCatalog);
  const fmt2 = useDisplayUsdFormatter();
  const menus = useStockReportColumnMenus(
    spc.prepaid ?? [],
    [
      {
        id: "type",
        label: t("container-detail-page.type"),
        kind: "text",
        value: (row) => codeLabel(row.chargeType),
      },
      {
        id: "description",
        label: t("container-detail-page.description"),
        kind: "text",
        value: (row) => row.notes || row.agentName,
      },
      { id: "amount", label: t("container-detail-page.amount"), kind: "number", value: (row) => row.amountPaidUsd },
      { id: "date", label: t("container-detail-page.date"), kind: "date", value: (row) => row.prepaidDate },
    ],
    String(spc.id),
    "sp-prepaid"
  );
  return (
    <Card>
      <CardHeader className="px-4 pt-4 pb-2">
        <CardTitle className="text-sm">{t("container-detail-page.prepaidCharges")}</CardTitle>
      </CardHeader>
      <CardContent className="p-0">
        <StockReportColumnControls menus={menus} phoneBreakpoint="sm" />
        <DataTable
          rows={menus.filteredRows}
          rowKey={(charge) => charge.id}
          emptyMessage={t("container-detail-page.noMatchingPrepaid")}
          columns={[
            {
              id: "type",
              header: t("container-detail-page.type"),
              headerMenu: menus.render("type", "desktop"),
              className: "text-sm capitalize",
              cell: (charge) => codeLabel(charge.chargeType),
            },
            {
              id: "description",
              header: t("container-detail-page.description"),
              headerMenu: menus.render("description", "desktop"),
              className: "text-sm text-muted-foreground",
              cell: (charge) => charge.notes || charge.agentName || "—",
            },
            {
              id: "amount",
              header: t("container-detail-page.amount"),
              headerMenu: menus.render("amount", "desktop"),
              align: "end",
              className: "text-sm tabular-nums font-medium",
              cell: (charge) => fmt2(charge.amountPaidUsd),
              total: (rows) => fmt2(sumRows(rows, (charge) => charge.amountPaidUsd)),
            },
            {
              id: "date",
              header: t("container-detail-page.date"),
              headerMenu: menus.render("date", "desktop"),
              className: "text-sm text-muted-foreground",
              cell: (charge) => charge.prepaidDate ?? "—",
            },
          ]}
        />
      </CardContent>
    </Card>
  );
}
