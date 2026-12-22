import assert from "node:assert/strict";
import test from "node:test";
import { customTypeError, typeOverrides, customPermissions } from "../shared/customUserTypes.ts";
import { applyUserFeatureOverrides, applyUserOverridesToErpPageKeys } from "../shared/userAccessOverrides.ts";

const entry = { id: "a", name: "Receiving", grants: ["page_dashboard"], members: [11, 22] };
const directory = { revision: 1, types: [entry] };
const eligible = new Set([11, 22, 33]);

test("one type manages multiple members and can be renamed without changing membership", () => {
  assert.equal(customTypeError(directory, { ...entry, name: "Dispatch" }, eligible), null);
  assert.equal(customTypeError(directory, { ...entry, id: "b", name: "New", members: [] }, eligible), null);
});

test("members must be unique, eligible and unassigned to other types", () => {
  for (const members of [[11, 11], [44], [22, 33]]) {
    assert.ok(customTypeError(directory, { ...entry, id: "b", name: "New", members }, eligible));
  }
});

test("names cannot shadow built-in roles or other types", () => {
  for (const name of [" ", "owner", " Manager ", "RECEIVING"]) {
    assert.ok(customTypeError(directory, { ...entry, id: "b", name, members: [] }, eligible));
  }
});

test("protected and unknown grants are refused", () => {
  for (const key of ["mod_settings", "act_manage_users", "page_settings", "remote_support_view", "toString"]) {
    assert.ok(customTypeError(directory, { ...entry, grants: [key] }, eligible));
    assert.ok(!customPermissions.some((item) => item.key === key));
  }
});

test("a shared change overrides role defaults and updates ERP page visibility", () => {
  const defaults = new Map([["act_create_voucher", true]]);
  const rows = typeOverrides(entry);
  const map = applyUserFeatureOverrides(defaults, "Normal User", rows);
  assert.equal(map.get("page_dashboard"), true);
  assert.equal(map.get("act_create_voucher"), false);
  const revoked = typeOverrides({ ...entry, grants: [] });
  assert.equal(applyUserFeatureOverrides(defaults, "Normal User", revoked).get("page_dashboard"), false);
  assert.deepEqual(applyUserOverridesToErpPageKeys("Normal User", [], rows, ["dashboard"]), ["dashboard"]);
  assert.deepEqual(applyUserOverridesToErpPageKeys("Normal User", ["dashboard"], revoked, ["dashboard"]), []);
  assert.deepEqual(applyUserFeatureOverrides(defaults, "Admin", rows), defaults);
});
