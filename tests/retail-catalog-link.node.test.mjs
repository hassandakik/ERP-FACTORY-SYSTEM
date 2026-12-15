import test from "node:test";
import assert from "node:assert/strict";
import { catalogCompany, catalogPhotoId, createCatalogLink, mayShareCatalog } from "../server/services/retail/catalogLink.ts";

test("catalog links are bound to the issuing company, expiry and secret", () => {
  const now = Date.now();
  const token = createCatalogLink(12, "test", now);
  assert.equal(catalogCompany(token, "test", now), 12);
  assert.equal(catalogCompany(token, "test", now + 90 * 86400000), null);
  assert.equal(catalogCompany(token, "other", now), null);
  assert.equal(catalogCompany(token, undefined, now), null);
  assert.equal(catalogCompany(token.replace(/^12/, "13"), "test", now), null);
  assert.equal(catalogCompany("", "test", now), null);
});

test("only company-wide admins and owners can share the selected company", () => {
  const context = { companyId: 4, role: "Owner", assignedLocationId: null, posViewOnly: false };
  assert.ok(mayShareCatalog(context, 4, "4"));
  assert.ok(mayShareCatalog({ ...context, role: "Admin" }, 4, "4"));
  for (const change of [{ companyId: 3 }, { assignedLocationId: 2 }, { posViewOnly: true }, { role: "Manager" }]) {
    assert.equal(mayShareCatalog({ ...context, ...change }, 4, "4"), false);
  }
  assert.equal(mayShareCatalog(context, 4, "5"), false);
});

test("only local retail images and legacy preview references are eligible", () => {
  assert.equal(catalogPhotoId("/api/retail/media/31"), 31);
  assert.equal(catalogPhotoId("/api/files/32/preview"), 32);
  for (const path of [null, "/api/files/2", "https://example.com/api/retail/media/31", "/api/retail/media/0"]) {
    assert.equal(catalogPhotoId(path), null);
  }
});
