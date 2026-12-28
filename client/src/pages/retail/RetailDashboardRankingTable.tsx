import { useDisplayUsdNumberFormatter } from "@/hooks/use-display-usd-formatter";
// Extracted from ./RetailDashboard.tsx to keep that module under the source-size cap.
import type { ReactNode } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatNumber } from "@/lib/format/numbers";
import { DataTable } from "@/components/ui/data-table";
import { StatCard } from "@/components/StatCard";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog, retailText } from "@/i18n/catalog/retail";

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
    throw new Error(body.message || retailText("retail.requestFailed", { status: response.status }));
  }
  return response.json();
}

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
  onClick,
}: {
  title: string;
  value: string;
  subtitle?: string;
  icon: ReactNode;
  onClick?: () => void;
}) {
  return <StatCard title={title} value={value} hint={subtitle} icon={icon} onClick={onClick} />;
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
  const { t } = useModuleTranslation(retailCatalog);
  const formatDisplayUsd = useDisplayUsdNumberFormatter();
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">{title}</CardTitle>
      </CardHeader>
      <CardContent className="p-0">
        <DataTable
          columns={[
            { id: "name", header: t("retail.name"), className: "font-medium", cell: (row) => label(row) },
            {
              id: "quantity",
              header: t("retail.qty"),
              numeric: true,
              value: (row) => row.quantity,
              format: (value) => quantity(value as number | undefined),
            },
            {
              id: "revenue",
              header: t("retail.revenue"),
              numeric: true,
              value: (row) => row.revenue,
              format: (value) => formatDisplayUsd((value as number | undefined) ?? 0, 2),
            },
            showProfit && {
              id: "profit",
              header: t("retail.profit"),
              numeric: true,
              value: (row) => row.profit,
              format: (value) => formatDisplayUsd((value as number | undefined) ?? 0, 2),
            },
          ]}
          rows={rows}
          rowKey={(row, index) => `${label(row)}-${index}`}
          emptyMessage={t("retail.noActivityInThis")}
          minimumWidth="420px"
          wrapperClassName="rounded-none border-x-0"
        />
      </CardContent>
    </Card>
  );
}
