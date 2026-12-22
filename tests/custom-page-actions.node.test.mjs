import { test } from "node:test";
import assert from "node:assert/strict";
import {
  reviewedPageActions,
  STOCK_TEMPLATE_EXPORT,
  STOCK_TEMPLATE_EXPORT_GRANTS,
  pageActionGrantError,
  selectedMutationRulesAllowed,
  selectedDeleteActionAllowed,
  validPageActionSignatures,
} from "../shared/customPageActions.ts";
import { customDataReadAllowed } from "../shared/customDataReadPolicy.ts";
import { customRoutePages } from "../shared/customRoutePages.ts";
import { duplicateCustomType, newCustomType, setCustomActionRestrictions } from "../shared/customTypeEditorTools.ts";
import fs from "node:fs";

test("action keys are exact reviewed signatures, never caller-provided page names", () => {
  const keys = reviewedPageActions.map((r) => r.signature);
  assert.equal(validPageActionSignatures(keys), true);
  assert.equal(validPageActionSignatures(["POST /api/unknown"]), false);
  assert.equal(validPageActionSignatures([keys[0], keys[0]]), false);
  const manifest = JSON.parse(fs.readFileSync("config/route-access-manifest.json", "utf8"));
  for (const { signature, page } of reviewedPageActions) {
    assert.ok(
      customRoutePages.some((r) => r.path === page),
      page
    );
    assert.ok(
      manifest.routes.some((r) => r.id.replace(/#\d+$/, "") === signature),
      signature
    );
  }
  const patch = "PATCH /api/stock-items/:id";
  const del = "DELETE /api/stock-items/:id";
  assert.equal(selectedMutationRulesAllowed(undefined, [patch], false), true);
  assert.equal(selectedMutationRulesAllowed([], [patch], false), false);
  assert.equal(selectedMutationRulesAllowed([patch], [patch + "#1"], false), true);
  assert.equal(selectedMutationRulesAllowed([patch], [patch, del], false), false);
  assert.equal(selectedMutationRulesAllowed([patch], [patch], true), false);
  assert.equal(selectedDeleteActionAllowed([patch], "erp.stock_items"), false);
  assert.equal(selectedDeleteActionAllowed([del], "erp.stock_items"), true);
});

test("document action selection cannot bypass the page or sensitive price and export grants", () => {
  const entry = {
    grants: [...STOCK_TEMPLATE_EXPORT_GRANTS],
    strictDataReads: true,
    pageActionSignatures: [STOCK_TEMPLATE_EXPORT],
    customRoutePaths: ["/stock", "/stock?tab=items"],
  };
  assert.equal(customDataReadAllowed(entry, [STOCK_TEMPLATE_EXPORT], false), true);
  assert.equal(customDataReadAllowed({ ...entry, pageActionSignatures: [] }, [STOCK_TEMPLATE_EXPORT], false), false);
  assert.equal(
    customDataReadAllowed(
      { ...entry, grants: entry.grants.filter((g) => g !== "fld_sell_price") },
      [STOCK_TEMPLATE_EXPORT],
      false
    ),
    false
  );
  assert.equal(
    customDataReadAllowed({ ...entry, customRoutePaths: ["/stock"] }, [STOCK_TEMPLATE_EXPORT], false),
    false
  );
  assert.equal(
    customDataReadAllowed({ ...entry, pageActionSignatures: undefined }, [STOCK_TEMPLATE_EXPORT], false),
    false
  );
  assert.equal(customDataReadAllowed(entry, [STOCK_TEMPLATE_EXPORT, "GET /api/unreviewed"], false), false);
});

test("activation and duplication preserve employees and do not implicitly grant operations", () => {
  const entry = newCustomType("type", "Warehouse");
  assert.equal(entry.pageActionSignatures, undefined);
  assert.ok(pageActionGrantError({ businessActions: undefined, pageActionSignatures: [] }));
  const source = { ...entry, members: [7], pageActionSignatures: ["PATCH /api/stock-items/:id"] };
  const copy = duplicateCustomType(source, "copy", "Copy");
  assert.deepEqual(copy.members, []);
  assert.deepEqual(copy.pageActionSignatures, source.pageActionSignatures);
  copy.pageActionSignatures.push("DELETE /api/stock-items/:id");
  assert.equal(source.pageActionSignatures.length, 1);
  assert.equal(setCustomActionRestrictions(source, false).pageActionSignatures, undefined);
});

test("each reviewed delete page has an independent resource window and unreviewed destructive signatures stay denied", () => {
  const manifest = JSON.parse(fs.readFileSync("config/route-access-manifest.json", "utf8"));
  const deletes = reviewedPageActions.filter((r) => r.action === "delete");
  assert.equal(new Set(deletes.map((r) => r.resource)).size, deletes.length);
  assert.equal(new Set(deletes.map((r) => r.page)).size, deletes.length);
  const keys = deletes.map((r) => r.signature);
  for (const route of manifest.routes.filter(
    (r) =>
      r.companyScope !== "none" &&
      (/^DELETE /.test(r.id) ||
        /^(POST|PATCH|PUT) .*\/(delete|bulk-delete|remove|purge|destroy|void|cancel|reverse|reversal|archive|clear|reset|discard|unpost|unfinalize|restore)([/#-]|$)/i.test(
          r.id
        ))
  )) {
    assert.equal(
      selectedMutationRulesAllowed(keys, [route.id], false),
      keys.includes(route.id.replace(/#\d+$/, "")),
      route.id
    );
  }
});
