import { codeLabel } from "@/components/CodeLabel";
import { DataTable } from "@/components/ui/data-table";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { StockReportColumnControls, useStockReportColumnMenus } from "@/pages/stock-ledger/stockReportColumnMenus";
// Extracted from ./SpContainerDetailView.tsx
import { CardContent } from "@/components/ui/card";
import type { SpContainerDetail } from "@/pages/containers/types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { containerDetailPageCatalog } from "@/i18n/catalog/container-detail-page";
import { sumRows } from "@/lib/sumRows";

export function SpContainerOffloadChargesTable({ spc }: { spc: SpContainerDetail }) {
  const { t } = useModuleTranslation(containerDetailPageCatalog);
  const fmt2 = useDisplayUsdFormatter();
  const menus = useStockReportColumnMenus(
    spc.offloadCharges ?? [],
    [
      {
        id: "type",
        label: t("container-detail-page.type"),
        kind: "text",
        value: (charge) => (charge.chargeType ? codeLabel(charge.chargeType) : null),
      },
      {
        id: "description",
        label: t("container-detail-page.description"),
        kind: "text",
        value: (charge) => charge.description,
      },
      { id: "amount", label: t("container-detail-page.amount"), kind: "number", value: (charge) => charge.amountUsd },
    ],
    JSON.stringify([spc.id, spc.offload?.id]),
    "sp-offload-charges"
  );
  return (
    <CardContent className="p-0">
      <StockReportColumnControls menus={menus} phoneBreakpoint="sm" />
      {(spc.offloadCharges ?? []).length > 0 ? (
        <DataTable
          rows={menus.filteredRows}
          rowKey={(charge) => charge.id}
          emptyMessage={t("container-detail-page.noChargesMatchColumn")}
          columns={[
            {
              id: "type",
              header: menus.render("type", "desktop"),
              className: "text-sm capitalize",
              cell: (charge) => codeLabel(charge.chargeType),
            },
            {
              id: "description",
              header: menus.render("description", "desktop"),
              className: "text-sm text-muted-foreground",
              cell: (charge) => charge.description || "—",
            },
            {
              id: "amount",
              header: menus.render("amount", "desktop"),
              align: "end",
              className: "text-sm tabular-nums font-medium",
              cell: (charge) => fmt2(charge.amountUsd),
              total: (rows) => fmt2(sumRows(rows, (charge) => charge.amountUsd)),
            },
          ]}
        />
      ) : (
        <p className="px-4 pb-4 text-sm text-muted-foreground">{t("container-detail-page.noChargesRecorded")}</p>
      )}
    </CardContent>
  );
}
