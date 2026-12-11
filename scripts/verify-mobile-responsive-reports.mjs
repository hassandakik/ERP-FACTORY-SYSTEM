#!/usr/bin/env node

import fs from "node:fs/promises";
import path from "node:path";

const ROOT = process.cwd();
const read = (file) => fs.readFile(path.join(ROOT, file), "utf8");

const report = await read("client/src/components/ui/responsive-report.tsx");
const chart = await read("client/src/components/ui/chart.tsx");
const statCard = await read("client/src/components/StatCard.tsx");
const categoryPie = await read("client/src/pages/factory/dailyproductionreport/components/CategoryPieChart.tsx");
const miniPie = await read("client/src/pages/factory/dailyproductionreport/components/MiniPieChart.tsx");
const donut = await read("client/src/pages/factory/dailyproductionreport/components/ProductionDonutPlot.tsx");
const premiumCss = await read("client/src/pages/factory/dailyproductionreport/components/production-overview-premium-kpis.css");
const failures = [];

for (const token of [
  "ResponsiveMetricGrid",
  "ResponsiveReportGrid",
  "ResponsiveChartPanel",
  "ResponsiveChartViewport",
  "ResponsiveLegendList",
  'data-responsive-chart-viewport="true"',
  "overflow-x-auto overscroll-x-contain",
]) {
  if (!report.includes(token)) failures.push(`Responsive report contract missing: ${token}`);
}

for (const token of [
  'data-responsive-chart="true"',
  'role="img"',
  "h-64 w-full min-w-0 max-w-full",
  "minWidth={0}",
  "minHeight={1}",
  "max-w-[min(20rem,calc(100vw-2rem))]",
  "flex-wrap items-center justify-center",
]) {
  if (!chart.includes(token)) failures.push(`Shared chart contract missing: ${token}`);
}

for (const token of [
  'data-responsive-stat-card="true"',
  "min-w-0 max-w-full",
  "wrap-break-word",
  "min-[360px]:text-2xl",
  'role={isClickable ? "button" : undefined}',
]) {
  if (!statCard.includes(token)) failures.push(`Responsive KPI contract missing: ${token}`);
}

for (const [name, contents] of [
  ["CategoryPieChart", categoryPie],
  ["MiniPieChart", miniPie],
]) {
  for (const token of [
    "ResponsiveChartPanel",
    "ResponsiveChartViewport",
    "ResponsiveLegendList",
    "production-premium-chart-content grid min-w-0",
    "ProductionDonutPlot",
    "w-full min-w-0 max-w-",
  ]) {
    if (!contents.includes(token)) failures.push(`${name} mobile contract missing: ${token}`);
  }
}

// The Factory charts now render a scalable SVG instead of a Recharts
// ResponsiveContainer. Verify the shared SVG and the actual phone grid rule.
for (const token of ['viewBox="0 0 152 116"', 'preserveAspectRatio="xMidYMin meet"', 'aria-label="Production 3D pie chart"']) {
  if (!donut.includes(token)) failures.push(`Production pie SVG contract missing: ${token}`);
}
if (!/@media\s*\(max-width:\s*420px\)\s*\{\s*\.factory-production-premium\s+\.production-premium-chart-content\s*\{\s*grid-template-columns:\s*minmax\(0,\s*1fr\)/.test(premiumCss)) {
  failures.push("Factory production pie and legend must stack on narrow phones");
}

for (const contents of [report, chart, statCard]) {
  for (const forbidden of ["useMutation(", "queryClient", 'fetch("/api/', "apiRequest(", "costPerKg"]) {
    if (contents.includes(forbidden)) failures.push(`Shared visualization primitive contains business logic: ${forbidden}`);
  }
}

if (failures.length) {
  console.error("Mobile responsiveness Phase 9 verification failed:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log(
  JSON.stringify(
    {
      phase: 9,
      status: "implemented",
      protectedContracts: 38,
      sqlRequired: false,
    },
    null,
    2
  )
);
