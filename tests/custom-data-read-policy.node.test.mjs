import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import {
  customDataReadAllowed,
  customDataWriteAllowed,
  verifiedCustomReadRules,
} from "../shared/customDataReadPolicy.ts";
import { customTypeGrantError } from "../shared/customUserTypes.ts";

const entry = {
  id: "pilot",
  name: "Pilot",
  members: [],
  grants: ["page_stock_items"],
  strictDataReads: true,
  businessActions: [],
};
const route = (signature) => [signature + "#1"];

test("existing assignments do not acquire new read restrictions", () => {
  assert.equal(customDataReadAllowed({ ...entry, strictDataReads: undefined }, [], true), true);
  assert.equal(customDataWriteAllowed({ ...entry, strictDataReads: undefined }, "factory.bales"), true);
});

test("pilot permits safe stock lookup but not full cost data or unreviewed endpoints", () => {
  assert.equal(customDataReadAllowed(entry, route("GET /api/stock-items/light"), false), true);
  assert.equal(customDataReadAllowed(entry, route("GET /api/stock-items"), false), false);
  assert.equal(customDataReadAllowed(entry, route("GET /api/stock-items/cost-dubai"), false), false);
  assert.equal(customDataReadAllowed(entry, route("GET /api/stock-items/light"), true), false);
  assert.equal(customDataReadAllowed(entry, ["GET /api/stock-items/light#1", "GET /api/unknown#1"], false), false);
  assert.equal(customDataReadAllowed(entry, [], false), false);
});

test("financial reads require both page and all relevant fields; writes cannot leak raw rows", () => {
  const all = { ...entry, grants: ["page_stock_items", "fld_cost_price", "fld_total_value", "fld_sell_price"] };
  assert.equal(customDataReadAllowed(all, ["GET /api/stock-items#1", "GET /api/stock-items#2"], false), true);
  assert.equal(customDataReadAllowed(all, route("GET /api/customers/stats"), false), false);
  assert.equal(customDataWriteAllowed(all, "erp.stock_items"), true);
  assert.equal(customDataWriteAllowed(entry, "erp.stock_items"), false);
  assert.equal(customDataWriteAllowed(all, "factory.mix_batches"), false);
  assert.equal(customTypeGrantError(entry), null);
  assert.notEqual(customTypeGrantError({ ...entry, businessActions: undefined }), null);
});

test("every allowed read signature is registered and company-bound", () => {
  const manifest = JSON.parse(readFileSync(new URL("../config/route-access-manifest.json", import.meta.url)));
  for (const rule of verifiedCustomReadRules) {
    const matches = manifest.routes.filter((row) => row.id.replace(/#\d+$/, "") === rule.signature);
    assert.ok(matches.length, rule.signature);
    assert.ok(
      matches.every((row) => !["none", "context-optional"].includes(row.companyScope)),
      rule.signature
    );
  }
});

test("masking opts into exact projected masters without granting financial reports or unknown endpoints", () => {
  const masked = { ...entry, maskFinancialFields: true };
  assert.equal(customTypeGrantError(masked), null);
  assert.notEqual(customTypeGrantError({ ...masked, strictDataReads: undefined }), null);
  assert.equal(customDataReadAllowed(masked, ["GET /api/stock-items#1", "GET /api/stock-items#2"], false), true);
  assert.equal(customDataReadAllowed(masked, route("GET /api/stock-items/:id"), false), true);
  assert.equal(customDataReadAllowed(masked, route("GET /api/stock-items/cost-dubai"), false), false);
  assert.equal(customDataReadAllowed(masked, route("GET /api/stock-items/:id/voucher-history"), false), false);
  assert.equal(customDataReadAllowed(masked, route("GET /api/stock-items/:id"), true), false);
  assert.equal(
    customDataReadAllowed({ ...masked, customRoutePaths: ["/stock"] }, route("GET /api/stock-items/:id"), false),
    false
  );
  const party = { ...masked, grants: ["page_suppliers", "page_customers"] };
  for (const sig of ["GET /api/suppliers", "GET /api/suppliers/:id", "GET /api/customers", "GET /api/customers/:id"]) {
    assert.equal(customDataReadAllowed(party, route(sig), false), true);
  }
  for (const sig of ["GET /api/suppliers/stats", "GET /api/customers/stats", "GET /api/customers/:id/transactions"]) {
    assert.equal(customDataReadAllowed(party, route(sig), false), false);
  }
});

test("every unreviewed company-bound manifest read fails closed with all catalog grants", () => {
  const manifest = JSON.parse(readFileSync(new URL("../config/route-access-manifest.json", import.meta.url)));
  const reviewed = new Set(verifiedCustomReadRules.map((rule) => rule.signature));
  const allRequired = [...new Set(verifiedCustomReadRules.flatMap((rule) => rule.grants ?? []))];
  for (const row of manifest.routes) {
    const signature = row.id.replace(/#\d+$/, "");
    if (
      !/^(GET|HEAD) /.test(signature) ||
      ["none", "context-optional"].includes(row.companyScope) ||
      reviewed.has(signature)
    )
      continue;
    assert.equal(customDataReadAllowed({ ...entry, grants: allRequired }, [row.id], false), false, row.id);
  }
});

test("the stock query directory requires its own selected page and never grants financial detail", () => {
  const query = { ...entry, grants: ["page_stock_query"], customRoutePaths: ["/stock", "/stock?tab=query"] };
  const directory = route("GET /api/stock-query/directory");
  assert.equal(customDataReadAllowed(query, directory, false), true);
  assert.equal(customDataReadAllowed(entry, directory, false), false);
  assert.equal(
    customDataReadAllowed({ ...query, customRoutePaths: ["/stock", "/stock?tab=items"] }, directory, false),
    false
  );
  assert.equal(customDataReadAllowed(query, route("GET /api/stock-items/:id/details"), false), false);
  assert.equal(customDataReadAllowed(query, route("GET /api/stock-query"), false), false);
  assert.equal(customDataReadAllowed(query, route("GET /api/my-permissions"), false), true);
  assert.equal(customDataReadAllowed(query, route("GET /api/settings/role-permissions"), false), false);
});

test("masked stock deletion is independent of costs but remains restricted to the selected stock page", () => {
  const masked = { ...entry, maskFinancialFields: true, customRoutePaths: ["/stock", "/stock?tab=items"] };
  assert.equal(customDataWriteAllowed(masked, "erp.stock_items", "delete"), true);
  assert.equal(customDataWriteAllowed(masked, "erp.stock_items", "edit"), false);
  assert.equal(customDataWriteAllowed(masked, "erp.stock_items", "create"), false);
  assert.equal(customDataWriteAllowed(masked, "erp.customers", "delete"), false);
  assert.equal(customDataWriteAllowed({ ...masked, customRoutePaths: ["/stock"] }, "erp.stock_items", "delete"), false);
  assert.equal(customDataWriteAllowed({ ...masked, grants: [] }, "erp.stock_items", "delete"), false);
  assert.equal(
    customDataWriteAllowed({ ...masked, maskFinancialFields: undefined }, "erp.stock_items", "delete"),
    false
  );
});
