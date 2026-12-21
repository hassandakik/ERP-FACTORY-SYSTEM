import assert from "node:assert/strict";
import test from "node:test";
import {
  CUSTOM_TYPE_PRESETS,
  duplicateCustomType,
  newCustomType,
  setSelectedKeys,
  setBusinessGrants,
} from "../shared/customTypeEditorTools.ts";
import { customTypeGrantError } from "../shared/customUserTypes.ts";
import { customBusinessCapabilities, validCustomBusinessGrants } from "../shared/customBusinessActions.ts";

test("presets are valid, deny mutations and have no assigned employees or financial fields", () => {
  for (const preset of CUSTOM_TYPE_PRESETS) {
    const entry = newCustomType("id", preset, preset);
    assert.equal(customTypeGrantError(entry), null);
    assert.deepEqual(entry.members, []);
    assert.deepEqual(entry.businessActions, []);
    assert.ok(
      entry.grants.every((key) => !key.startsWith("fld_") && !key.startsWith("exp_") && !key.startsWith("act_"))
    );
  }
});

test("duplicate retains permissions but never user assignments, and is independent", () => {
  const source = {
    ...newCustomType("a", "Accountant", "accountant"),
    members: [17],
    businessActions: [{ resource: "erp.customers", action: "delete", days: 7 }],
  };
  const copy = duplicateCustomType(source, "b", "Copy");
  assert.deepEqual(copy.members, []);
  assert.equal(copy.id, "b");
  assert.deepEqual(copy.businessActions, source.businessActions);
  copy.grants.push("page_dashboard");
  copy.businessActions[0].days = 1;
  assert.ok(!source.grants.includes("page_dashboard"));
  assert.equal(source.businessActions[0].days, 7);
});

test("bulk controls preserve hidden selections and preexisting deletion windows", () => {
  assert.deepEqual(setSelectedKeys(["hidden", "a"], ["a", "b"], true), ["hidden", "a", "b"]);
  assert.deepEqual(setSelectedKeys(["hidden", "a"], ["a", "b"], false), ["hidden"]);
  const original = [{ resource: "erp.customers", action: "delete", days: 7 }];
  const result = setBusinessGrants(original, customBusinessCapabilities, true);
  assert.equal(validCustomBusinessGrants(result), true);
  assert.equal(result.find((x) => x.resource === "erp.customers" && x.action === "delete").days, 7);
  assert.ok(result.every((x) => !Object.hasOwn(x, "signature")));
  assert.deepEqual(setBusinessGrants(original, [{ resource: "system.users", action: "delete" }], true), original);
});
