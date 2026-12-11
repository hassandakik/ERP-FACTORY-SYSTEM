import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
// Extracted from ./RetailDashboard.tsx to keep that module under the source-size cap.
import type { ReactNode } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatNumber } from "@/lib/format/numbers";
import { DataTable } from "@/components/ui/data-table";

export interface DashboardRow {
  product_id?: number;
  location_id?: number;
  variant_id?: number;
  product_name?: string;
  product_code?: string;
  code?: string;
  name?: string;
  brand?: string;
  brand_name?: string;
  color?: string;
  size?: string;
  barcode?: string;
  location_name?: string;
  quantity?: number;
  revenue?: number;
  cogs?: number;
  profit?: number;
  threshold?: number;
  last_sale_at?: string | null;
}

export interface RetailDashboardData {
  period: { from: string; to: string; locationId: number | null };
  summary: {
    inventory_quantity: number;
    inventory_value: number;
    product_count: number;
    variant_count: number;
    low_stock_count: number;
    out_of_stock_count: number;
    revenue: number;
    cogs: number;
    gross_profit: number;
    units_sold: number;
    sale_lines: number;
  };
  bestSellingProducts: DashboardRow[];
  bestSellingBrands: DashboardRow[];
  bestSellingSizes: DashboardRow[];
  salesByLocation: DashboardRow[];
  lowStock: DashboardRow[];
  outOfStock: DashboardRow[];
  slowMoving: DashboardRow[];
  profitByProduct: DashboardRow[];
  profitByBrand: DashboardRow[];
}

export interface RetailAudit {
  ready: boolean;
  errors: number;
  warnings: number;
  issues: Array<{
    code: string;
    severity: "error" | "warning";
    count: number;
    message: string;
  }>;
}

export async function getJson<T>(url: string): Promise<T> {
  const response = await fetch(url, { credentials: "include" });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.message || `Request failed (${response.status})`);
  }
  return response.json();
}

export const money = (value: number | undefined) =>
  formatNumber(Number(value ?? 0), { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const quantity = (value: number | undefined) => formatNumber(Number(value ?? 0), { maximumFractionDigits: 2 });

export function isoDateInput(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function SummaryCard({
  title,
  value,
  subtitle,
  icon,
}: {
  title: string;
  value: string;
  subtitle?: string;
  icon: ReactNode;
}) {
  return (
    <Card>
      <CardContent className="p-3 sm:p-4 md:p-5">
        <div className="flex items-start justify-between gap-2 sm:gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{title}</p>
            <p className="mt-1 text-lg font-semibold tabular-nums wrap-anywhere sm:text-2xl">{value}</p>
            {subtitle ? <p className="mt-1 text-xs text-muted-foreground">{subtitle}</p> : null}
          </div>
          <div className="hidden rounded-lg border bg-muted/30 p-2 text-muted-foreground min-[400px]:block">{icon}</div>
        </div>
      </CardContent>
    </Card>
  );
}

export function RankingTable({
  title,
  rows,
  label,
  showProfit = false,
}: {
  title: string;
  rows: DashboardRow[];
  label: (row: DashboardRow) => string;
  showProfit?: boolean;
}) {
  const formatDisplayUsd = useDisplayUsdFormatter();
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">{title}</CardTitle>
      </CardHeader>
      <CardContent className="p-0">
        <DataTable
          columns={[
            { id: "name", header: "Name", className: "font-medium", cell: (row) => label(row) },
            {
              id: "quantity",
              header: "Qty",
              numeric: true,
              value: (row) => row.quantity,
              format: (value) => quantity(value as number | undefined),
            },
            {
              id: "revenue",
              header: "Revenue",
              numeric: true,
              value: (row) => row.revenue,
              format: (value) => formatDisplayUsd((value as number | undefined) ?? 0, 2),
            },
            showProfit && {
              id: "profit",
              header: "Profit",
              numeric: true,
              value: (row) => row.profit,
              format: (value) => formatDisplayUsd((value as number | undefined) ?? 0, 2),
            },
          ]}
          rows={rows}
          rowKey={(row, index) => `${label(row)}-${index}`}
          emptyMessage="No activity in this period."
          minimumWidth="420px"
          wrapperClassName="rounded-none border-x-0"
        />
      </CardContent>
    </Card>
  );
}
