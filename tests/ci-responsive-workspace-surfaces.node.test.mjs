import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("workspace table budgets grow with available viewport height and print without clipping", () => {
  const css = source("client/src/styles/mobile/mobile-viewport.css");
  for (const token of ["table", "editor", "side-list"]) {
    assert.match(css, new RegExp(`--workspace-${token}-max-height: max\\(.*var\\(--app-workspace-height\\)`));
  }
  assert.match(css, /max-height: none !important/);
  assert.match(source("client/src/components/ui/table.tsx"), /w-full min-w-0 max-w-full/);
});

test("transfer matrix uses container width and can release the side panel", () => {
  const view = source("client/src/pages/stock-transfer-order/StockTransferOrderView.tsx");
  assert.match(view, /@container min-w-0/);
  assert.match(view, /@min-\[60rem\]:grid-cols-\[minmax\(0,1fr\)_minmax\(16rem,22rem\)\]/);
  assert.match(view, /aria-expanded=\{!orderPanelCollapsed\}/);
  assert.match(view, /md:hidden phone-land:block/);
});

test("operational routes fill the workspace while compact dialogs keep actions reachable", () => {
  for (const path of [
    "sales-report/SalesReportLegacy.tsx",
    "factory/FactoryMhdViewManagerPage.tsx",
    "retail/RetailSalesHistory.tsx",
  ]) {
    const route = source("client/src/pages/" + path);
    assert.match(route, /w-full min-w-0 max-w-full/);
    assert.doesNotMatch(route, /container mx-auto|max-w-\[1400px\]/);
  }
  const phone = source("client/src/components/ui/phone-sheet.tsx");
  assert.match(phone, /grid-cols-\[minmax\(0,1fr\)\]/);
  assert.match(phone, /compactDesktopFooter: "workspace-dialog-footer"/);
  assert.match(source("client/src/styles/mobile/mobile-viewport.css"), /@media \(max-height: 700px\)/);
});
