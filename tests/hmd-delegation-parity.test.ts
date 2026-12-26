import { expect, it } from "vitest";
import { verifiedCustomAction } from "../shared/customBusinessActions";
import { isCreateOnlyVerifiedSignature } from "../shared/createOnlyRolePolicy";
import { verifiedMasterCreate } from "../server/services/hmdConnector/businessDelegation";
import entries from "../server/services/hmdConnector/business-writes.json";
import { cases } from "./hmd-action-cases";

it("matches every connector delegation case to the ERP's handler-reviewed action and permission", () => {
  const key = (entry: (typeof entries)[number]) =>
    [entry.resource, entry.action, entry.permission, entry.routeId].join(":");
  const reviewed = entries.filter((entry) => {
    const grant = verifiedCustomAction([entry.routeId], false);
    if (!grant) return false;
    expect([entry.permission, entry.action], entry.routeId).toEqual([grant.resource, grant.action]);
    return true;
  });
  expect(
    cases
      .filter((entry) => entry.delegated)
      .map(key)
      .sort()
  ).toEqual(reviewed.map(key).sort());
  const creates = entries.filter((entry) => {
    const [method, path] = entry.routeId.replace(/#\d+$/, "").split(" ");
    const allowed = entry.action === "create" && isCreateOnlyVerifiedSignature(method, path);
    expect(verifiedMasterCreate(entry.resource, entry.action), entry.routeId).toBe(allowed);
    return allowed;
  });
  expect(
    cases
      .filter((entry) => entry.createOnly)
      .map(key)
      .sort()
  ).toEqual(creates.map(key).sort());
});
