import { test } from "node:test";
import assert from "node:assert/strict";
import {
  customRouteAllowed,
  customHubTabAllowed,
  customRoutePages,
  validCustomRoutePaths,
} from "../shared/customRoutePages.ts";
import { customDataReadAllowed, customDataWriteAllowed } from "../shared/customDataReadPolicy.ts";

test("each catalogued route can be restricted independently; absent is legacy and empty denies all", () => {
  assert.equal(new Set(customRoutePages.map((page) => page.path)).size, customRoutePages.length);
  for (const { path } of customRoutePages.filter((page) => !page.path.includes("?"))) {
    const concrete = path.replace(/:[A-Za-z]+/g, "987654");
    assert.equal(customRouteAllowed([path], concrete), true, path);
    assert.equal(customRouteAllowed([], concrete), false);
    assert.equal(customRouteAllowed(undefined, concrete), true);
  }
  assert.equal(customRouteAllowed(["/sales-report"], "/sales-report/detail"), false);
  assert.equal(customRouteAllowed(["/sales-report/detail"], "/sales-report"), false);
  assert.equal(customRouteAllowed(["/sales-report"], "/sales-report?filter=foo"), true);
  assert.equal(customRouteAllowed(["/sales-report"], "/unknown-future-route"), false);
  assert.equal(customRouteAllowed(["/factory/containers/:id"], "/factory/containers/new"), false);
  assert.equal(validCustomRoutePaths(["/sales-report", "/sales-report"]), false);
  assert.equal(validCustomRoutePaths(["/not-known"]), false);
});

test("a direct API request cannot bypass the selected master route or sensitive grants", () => {
  const entry = {
    strictDataReads: true,
    grants: ["page_stock_items", "fld_cost_price", "fld_total_value", "fld_sell_price"],
  };
  const route = ["GET /api/stock-items/:id"];
  assert.equal(customDataReadAllowed(entry, route, false), true);
  assert.equal(customDataReadAllowed({ ...entry, customRoutePaths: ["/parties"] }, route, false), false);
  assert.equal(
    customDataReadAllowed({ ...entry, customRoutePaths: ["/stock", "/stock?tab=items"] }, route, false),
    true
  );
  assert.equal(
    customDataReadAllowed(
      { ...entry, customRoutePaths: ["/stock", "/stock?tab=items"], grants: ["page_stock_items"] },
      route,
      false
    ),
    false
  );
  assert.equal(customDataWriteAllowed({ ...entry, customRoutePaths: [] }, "erp.stock_items"), false);
  assert.equal(
    customDataWriteAllowed({ ...entry, customRoutePaths: ["/stock", "/stock?tab=items"] }, "erp.stock_items"),
    true
  );
  assert.equal(customDataReadAllowed({ ...entry, customRoutePaths: [] }, ["GET /api/my-erp-pages"], false), true);
});

test("hub tabs require an independent selection as well as their parent", () => {
  assert.equal(customHubTabAllowed(["/stock"], "/stock", "items"), false);
  assert.equal(customHubTabAllowed(["/stock?tab=items"], "/stock", "items"), false);
  assert.equal(customHubTabAllowed(["/stock", "/stock?tab=items"], "/stock", "items"), true);
  assert.equal(customHubTabAllowed(["/stock", "/stock?tab=items"], "/stock", "offload"), false);
  assert.equal(customHubTabAllowed(undefined, "/stock", "offload"), true);
});
