import { useState } from "react";
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from "recharts";

type DonutSlice = { name: string; value: number; color: string };

/** The plot is square and its radius follows the measured space, never the card's nominal width. */
export function ProductionDonutPlot({ slices, total }: { slices: DonutSlice[]; total: number }) {
  const [radius, setRadius] = useState<number>();
  return (
    <div className="production-donut-area" data-testid="production-donut-plot">
      <ResponsiveContainer
        width="100%"
        height="100%"
        aspect={1}
        minWidth={0}
        minHeight={1}
        onResize={(width, height) => {
          if (width > 0 && height > 0) {
            setRadius(Math.max(0, Math.floor(Math.min(width, height) / 2) - 3));
          }
        }}
      >
        <PieChart margin={{ top: 0, right: 0, bottom: 0, left: 0 }}>
          <Pie
            data={slices}
            cx="50%"
            cy="50%"
            innerRadius={radius === undefined ? "61%" : radius * 0.65}
            outerRadius={radius ?? "94%"}
            paddingAngle={2}
            dataKey="value"
            strokeWidth={0}
            isAnimationActive={false}
          >
            {slices.map((slice) => (
              <Cell key={slice.name} fill={slice.color} />
            ))}
          </Pie>
          <Tooltip
            formatter={(value) => [`${Math.round(Number(value)).toLocaleString()} kg`, ""]}
            contentStyle={{ fontSize: 11, borderRadius: 6, maxWidth: "calc(100vw - 2rem)" }}
          />
        </PieChart>
      </ResponsiveContainer>
      <div className="production-donut-total" aria-hidden="true">
        {Math.round(total).toLocaleString()} kg<small>Total</small>
      </div>
    </div>
  );
}
