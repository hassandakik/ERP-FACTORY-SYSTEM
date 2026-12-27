import { LineChart, Line, CartesianGrid, XAxis, YAxis, Tooltip, Legend } from "recharts";
import { formatFixed } from "@/lib/format";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { financialCatalog } from "@/i18n/catalog/financial";

/** Monthly expense against budget. The data keys name the series; the legend shows them translated. */
export function CostTrendChart({
  data,
  showUnallocated,
  showInventory,
  ...size
}: {
  data: Record<string, string | number>[];
  showUnallocated: boolean;
  showInventory: boolean;
  /** Set by ResponsiveContainer. */
  width?: number;
  height?: number;
}) {
  const { t } = useModuleTranslation(financialCatalog);
  return (
    <LineChart {...size} data={data} margin={{ top: 10, right: 18, left: 4, bottom: 4 }}>
      <CartesianGrid strokeDasharray="3 3" />
      <XAxis dataKey="month" fontSize={11} />
      <YAxis fontSize={11} width={65} />
      <Tooltip formatter={(v) => formatFixed(String(v))} />
      <Legend />
      <Line
        type="monotone"
        dataKey="Expense"
        name={t("financial.expenseSeries")}
        stroke="#2463af"
        dot={false}
        strokeWidth={2}
      />
      <Line
        type="monotone"
        dataKey="Budget"
        name={t("financial.budget")}
        stroke="#c68624"
        dot={false}
        strokeWidth={2}
      />
      {showUnallocated && (
        <Line
          type="monotone"
          dataKey="Unallocated"
          name={t("financial.unallocated2")}
          stroke="#b74c55"
          dot={false}
          strokeWidth={1}
        />
      )}
      {showInventory && (
        <Line
          type="monotone"
          dataKey="Inventory (separate)"
          name={t("financial.inventorySeparate")}
          stroke="#72768a"
          dot={false}
          strokeWidth={1}
        />
      )}
    </LineChart>
  );
}
