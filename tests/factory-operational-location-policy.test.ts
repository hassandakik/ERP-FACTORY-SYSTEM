import { describe, expect, it } from "vitest";
import { operationalLocationAllowed, resolveFactoryOperationalLocations } from "../shared/factoryOperationalLocation";

const port = { id: 10, name: "Beirut Port Location", companyId: 7, active: true };
const lost = { id: 11, name: "LOST BALES", companyId: 7, active: true };
const company = { id: 7, name: "BEIRUT FACTORY" };

describe("Beirut operational warehouse policy", () => {
  it("defaults to Beirut Port and permits only it for ordinary users", () => {
    const policy = resolveFactoryOperationalLocations({ ...company, role: "Normal User" }, [lost, port]);
    expect(policy.options).toEqual([port]);
    expect(policy.defaultLocationId).toBe(10);
    expect(operationalLocationAllowed(policy, "10")).toBe(true);
    expect(operationalLocationAllowed(policy, 11)).toBe(false);
    expect(operationalLocationAllowed(policy, null)).toBe(false);
  });
  it.each(["Admin", "Owner", "Developer"])("defaults to port but retains %s warehouse access", role => {
    const policy = resolveFactoryOperationalLocations({ ...company, role }, [lost, port]);
    expect(policy.defaultLocationId).toBe(10);
    expect(policy.options).toHaveLength(2);
    expect(operationalLocationAllowed(policy, 11)).toBe(true);
  });
  it("does not impose a Beirut restriction on another company", () => {
    const policy = resolveFactoryOperationalLocations({ id: 8, name: "Another Factory", role: "Normal User" },
      [port, { ...lost, companyId: 8 }]);
    expect(policy.restricted).toBe(false);
    expect(policy.options).toHaveLength(1);
  });
  it("fails closed for missing, inactive, ambiguous or conflicting assigned ports", () => {
    for (const [locations, assignedLocationId] of [
      [[lost], null], [[lost, { ...port, active: false }], null],
      [[lost, port, { ...port, id: 12 }], null], [[lost, port], 11],
    ] as const) {
      const policy = resolveFactoryOperationalLocations({ ...company, role: "Manager", assignedLocationId }, locations);
      expect(policy.options).toEqual([]);
      expect(operationalLocationAllowed(policy, 10)).toBe(false);
      expect(operationalLocationAllowed(policy, 11)).toBe(false);
    }
  });
});
