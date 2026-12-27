// Extracted from ./RetailDashboard.tsx
import { formatDate } from "@/lib/format";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable } from "@/components/ui/data-table";
import { quantity, type DashboardRow } from "./RetailDashboardRankingTable";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";

export interface Location {
  id: number;
  name: string;
  active?: boolean;
}

export function StockTable({
  title,
  rows,
  mode,
}: {
  title: string;
  rows: DashboardRow[];
  mode: "low" | "out" | "slow";
}) {
  const { t } = useModuleTranslation(retailCatalog);
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">{title}</CardTitle>
      </CardHeader>
      <CardContent className="p-0">
        <DataTable
          columns={[
            {
              id: "product",
              header: t("retail.product"),
              cell: (row) => (
                <>
                  <div className="font-medium">{row.name ?? row.product_name ?? "—"}</div>
                  <div className="text-xs text-muted-foreground">{row.code ?? row.product_code ?? row.barcode}</div>
                </>
              ),
            },
            { id: "color", header: t("retail.color"), value: (row) => row.color },
            { id: "size", header: t("retail.size"), value: (row) => row.size },
            mode === "low" && { id: "location", header: t("retail.location"), value: (row) => row.location_name },
            {
              id: "quantity",
              header: t("retail.qty"),
              numeric: true,
              className: "font-medium",
              value: (row) => row.quantity,
              format: (value) => quantity(value as number | undefined),
            },
            mode === "low" && {
              id: "threshold",
              header: t("retail.lowAt"),
              numeric: true,
              value: (row) => row.threshold,
              format: (value) => quantity(value as number | undefined),
            },
            mode === "slow" && {
              id: "lastSale",
              header: t("retail.lastSale"),
              className: "text-muted-foreground",
              cell: (row) => (row.last_sale_at ? formatDate(row.last_sale_at) : t("retail.never")),
            },
          ]}
          rows={rows}
          rowKey={(row, index) => `${row.variant_id ?? index}-${row.location_id ?? "all"}`}
          emptyMessage={t("retail.nothingToReview")}
          minimumWidth="620px"
          wrapperClassName="rounded-none border-x-0"
        />
      </CardContent>
    </Card>
  );
}
