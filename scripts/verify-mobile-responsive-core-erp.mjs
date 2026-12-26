#!/usr/bin/env node

import fs from "node:fs/promises";
import path from "node:path";
import { readModuleFamily } from "./lib/readModuleFamily.mjs";

// This source-contract verifier is intentionally independent of server, API, and database behavior.
const ROOT = process.cwd();
const read = (file) => fs.readFile(path.join(ROOT, file), "utf8");

const core = await read("client/src/components/ui/core-erp-mobile.tsx");
const tabs = await read("client/src/components/ui/tabs.tsx");
const periodFilter = readModuleFamily(path.join(ROOT, "client/src/components/ui/period-filter.tsx"));
// The ERP Daybook filters render through the shared Daybook filter bar.
const daybookFilters = `${await read("client/src/pages/daybook/DaybookFilters.tsx")}\n${await read("client/src/components/daybook/DaybookFilterBar.tsx")}`;
// Read the page with its extracted siblings (see ./lib/readModuleFamily.mjs).
const stockHistory = readModuleFamily(path.join(ROOT, "client/src/pages/stock-item-history/StockItemHistory.tsx"));
const browserCompat = readModuleFamily(path.join(ROOT, "client/src/styles/mobile/mobile-browser-compat.css"));
const failures = [];
if (!/hasData\s*\?\s*\(\s*<button\s+type="button"/.test(stockHistory)) {
  failures.push("Stock history mobile contract missing a conditional month button");
}

for (const token of [
  "CoreErpPage",
  "CoreErpHeader",
  "CoreErpHeaderActions",
  "CoreErpFilterGrid",
  "CoreErpSummaryGrid",
  "CoreErpSummaryItem",
  "CoreErpSummaryLabel",
  "CoreErpSummaryValue",
  'data-core-erp-page="true"',
  'data-core-erp-filters="true"',
  'data-core-erp-summary="true"',
  "min-[360px]:grid-cols-2",
  "min-[420px]:grid-cols-2",
]) {
  if (!core.includes(token)) failures.push(`Core ERP layout contract missing: ${token}`);
}

for (const token of [
  'role="tablist"',
  'data-responsive-tabs="true"',
  // Tabs that do not fit move into the "More" menu (#3769) instead of a sideways scroll strip.
  'className="ui-tabs-more"',
  'className="ui-tabs-list"',
  'role="tab"',
  "aria-selected={active}",
]) {
  if (!tabs.includes(token)) failures.push(`Responsive tabs contract missing: ${token}`);
}

const tabsCss = readModuleFamily(path.join(ROOT, "client/src/styles/ui-tabs.css"));
for (const token of [".ui-tabs-list {", "flex-wrap: nowrap;", ".ui-tabs-more", "min-height: 2.75rem;"]) {
  if (!tabsCss.includes(token)) failures.push(`Responsive tabs stylesheet missing: ${token}`);
}

for (const token of [
  "useIsMobile",
  "numberOfMonths={isMobile ? 1 : 2}",
  "DialogBody",
  "w-full min-w-0 justify-between",
  "max-w-[calc(100vw-1rem)]",
]) {
  if (!periodFilter.includes(token)) failures.push(`Responsive period filter contract missing: ${token}`);
}

for (const token of [
  "CoreErpFilterGrid",
  'label={t("daybook.daybookFilters")}',
  'data-testid="select-voucher-type"',
  'data-testid="select-status-filter"',
  'searchTestId = "input-search"',
  "overflow-x-auto overscroll-x-contain",
]) {
  if (!daybookFilters.includes(token)) failures.push(`Daybook mobile contract missing: ${token}`);
}

for (const token of [
  "CoreErpPage",
  "CoreErpHeaderActions",
  "CoreErpSummaryGrid",
  "ResponsiveDataList",
  "ResponsiveDataListField",
  // Phone month cards open through a native button, which handles Enter and Space itself.
  "onClick={() => hasData && handleMonthClick(month.month)}",
  'minimumWidth="52rem"',
  'scrollLabel={t("stock-items.stockItemMonthlySummary2")}',
]) {
  if (!stockHistory.includes(token)) failures.push(`Stock history mobile contract missing: ${token}`);
}

for (const token of [
  "[data-core-erp-page]",
  "[data-core-erp-filters]",
  "[data-core-erp-actions]",
  '[data-responsive-tabs="true"]',
  "-webkit-overflow-scrolling: touch",
]) {
  if (!browserCompat.includes(token)) failures.push(`Browser compatibility contract missing: ${token}`);
}

for (const source of [core, tabs, periodFilter]) {
  for (const forbidden of [
    "useMutation(",
    "queryClient",
    "adjustInventory",
    "costPerKg",
    "ledgerAccount",
    'fetch("/api/',
  ]) {
    if (source.includes(forbidden)) failures.push(`Shared core ERP primitive contains business logic: ${forbidden}`);
  }
}

if (failures.length) {
  console.error("Mobile responsiveness Phase 6 verification failed:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log(
  JSON.stringify(
    {
      phase: 6,
      status: "implemented",
      protectedContracts: 49,
      sqlRequired: false,
    },
    null,
    2
  )
);
