// Extracted from ./RetailDashboard.tsx
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable } from "@/components/ui/data-table";
import { quantity, type DashboardRow } from "./RetailDashboardRankingTable";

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
              header: "Product",
              cell: (row) => (
                <>
                  <div className="font-medium">{row.name ?? row.product_name ?? "—"}</div>
                  <div className="text-xs text-muted-foreground">{row.code ?? row.product_code ?? row.barcode}</div>
                </>
              ),
            },
            { id: "color", header: "Color", value: (row) => row.color },
            { id: "size", header: "Size", value: (row) => row.size },
            mode === "low" && { id: "location", header: "Location", value: (row) => row.location_name },
            {
              id: "quantity",
              header: "Qty",
              numeric: true,
              className: "font-medium",
              value: (row) => row.quantity,
              format: (value) => quantity(value as number | undefined),
            },
            mode === "low" && {
              id: "threshold",
              header: "Low at",
              numeric: true,
              value: (row) => row.threshold,
              format: (value) => quantity(value as number | undefined),
            },
            mode === "slow" && {
              id: "lastSale",
              header: "Last sale",
              className: "text-muted-foreground",
              cell: (row) => (row.last_sale_at ? new Date(row.last_sale_at).toLocaleDateString() : "Never"),
            },
          ]}
          rows={rows}
          rowKey={(row, index) => `${row.variant_id ?? index}-${row.location_id ?? "all"}`}
          emptyMessage="Nothing to review."
          minimumWidth="620px"
          wrapperClassName="rounded-none border-x-0"
        />
      </CardContent>
    </Card>
  );
}
