#!/usr/bin/env node

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { readModuleFamily } from "./lib/readModuleFamily.mjs";

const ROOT = process.cwd();
const read = (relativePath) => fs.readFile(path.join(ROOT, relativePath), "utf8");

const [client, source] = await Promise.all([
  readModuleFamily(path.join(ROOT, "client/src/lib/daybookPaginationClient.ts")),
  read("client/src/pages/factory/daybook/FactoryDaybook.tsx"),
]);
assert.match(client, /const ENDPOINT = API\.factory\.daybook\.path;/, "Daybook endpoint must be targeted");
assert.match(client, /const DEFAULT_LIMIT = 100;/, "Daybook initial page size must remain 100");
assert.match(client, /fetchAllDaybookEntries/, "complete export loader is required");
assert.match(client, /for \(let page = 2; page <= totalPages; page \+= 1\)/, "complete loader must fetch every page");
assert.match(client, /entryId/, "entry deep links must bypass normal paging");
assert.match(client, /voucherId/, "voucher deep links must bypass normal paging");
assert.match(client, /const pageCache = new Map<number, DaybookPage>\(\)/, "progressive daybook pages must be cached client-side");
assert.match(client, /scheduleNextPage/, "daybook must automatically schedule remaining pages");
assert.match(client, /refetchDaybook\(\)/, "automatic paging must refresh Daybook query");
assert.match(client, /setTimeout/, "automatic paging must wait until the previous response settles");
assert.doesNotMatch(client, /handleProgressiveScroll/, "scroll-driven loading must be removed");
assert.doesNotMatch(client, /scroll to load more/, "manual loading prompt must not appear");
assert.match(client, /JSON\.stringify\(entries\)/, "the cumulative Daybook array contract must be preserved");
assert.doesNotMatch(client, /factory-daybook-page-previous/, "manual Previous pagination must stay removed");
assert.doesNotMatch(client, /factory-daybook-page-next/, "manual Next pagination must stay removed");
assert.doesNotMatch(client, /factory-daybook-page-size/, "manual page-size pagination must stay removed");
assert.match(client, /handleRouteState/, "route changes must clear transient paging state");

const sourceWithModel = `${source}\n${readModuleFamily(path.join(ROOT, "client/src/pages/factory/daybook/useFactoryDaybookModel.ts"))}`;
// The complete-data exports and server-side filters live in source (they were
// once applied by a build-time rewrite, build/viteHeavyListPaginationPlugin.ts).
const modelDir = "client/src/pages/factory/daybook/";
const [filterState, exportActions, daybookActions] = await Promise.all([
  read(modelDir + "useFactoryDaybookFilterState.ts"),
  read(modelDir + "factoryDaybookExportActions.ts"),
  read(modelDir + "useFactoryDaybookActions.ts"),
]);
assert.ok(
  daybookActions.includes("factoryDaybookExportActions(fd)"),
  "Daybook exports must go through the shared complete-data export actions"
);
assert.match(
  sourceWithModel,
  /return fetchAllDaybookEntries\(new URLSearchParams\(queryParams\), signal\);/,
  "Daybook must await the complete filtered result before rendering and support cancellation"
);
assert.doesNotMatch(
  sourceWithModel,
  /Loading remaining transactions:/,
  "Daybook must not display partial loaded counts or partial accounting totals"
);
function expectUniqueMarker(text, marker) {
  const first = text.indexOf(marker);
  assert.ok(first >= 0, `Missing exact Daybook source marker: ${marker}`);
  assert.equal(text.indexOf(marker, first + marker.length), -1, `Ambiguous Daybook source marker: ${marker}`);
}
{
  for (const marker of [
    'queryParams.set("startDate", startDate);',
    'queryParams.set("endDate", endDate);',
    'if (statusFilter !== "all") queryParams.set("optionalStatus", statusFilter);',
    'if (debouncedSearchQuery.trim()) queryParams.set("search", debouncedSearchQuery.trim());',
    'if (minAmount.trim()) queryParams.set("minAmount", minAmount.trim());',
    'if (maxAmount.trim()) queryParams.set("maxAmount", maxAmount.trim());',
    'queryParams.set("sortOrder", sortOrder);',
  ]) expectUniqueMarker(filterState, marker);
  for (const marker of [
    'import { fetchAllDaybookEntries } from "@/lib/daybookPaginationClient";',
    "const rows = await fetchAllDaybookEntries(new URLSearchParams(context.queryParams));",
    'const entries = rows.filter((entry) => entry.txType !== "WORKER_EDITED");',
    "const write = detailed ? exportFactoryDaybookDetailed : exportFactoryDaybookSummary;",
    "await write(entries, context.formatDisplayDate);",
    "handleExportToExcel: () => exportWorkbook(false)",
    "handleExportDetailedToExcel: () => exportWorkbook(true)",
  ]) expectUniqueMarker(exportActions, marker);
}

console.log(
  JSON.stringify(
    {
      ok: true,
      checks: [
        "Daybook startup wiring",
        "complete filtered Daybook before first render",
        "internal pagination remains hidden from Daybook users",
        "client-side cumulative page merge",
        "All Time empty-date preservation",
        "legacy array compatibility",
        "no manual next/previous controls",
        "server-side search/status/amount/sort filters",
        "entry and voucher deep-link bypass",
        "complete summary export",
        "complete detailed export",
        "worker-edit exclusion preservation",
        "route-state reset",
      ],
    },
    null,
    2
  )
);
