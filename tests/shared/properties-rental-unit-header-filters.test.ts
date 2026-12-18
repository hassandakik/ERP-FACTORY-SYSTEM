import { describe, expect, it } from "vitest";
import { createColumnHeaderContract } from "../../shared/columnHeaderFilters";
import { applyLoadedColumnHeaders } from "../../shared/loadedColumnHeaders";
import {
  eligibleRentalContracts,
  propertyRentalHeaderFields,
  propertyRentalHeaderKinds,
  propertyRentalHeaderValues,
  retainRentalGroups,
} from "../../client/src/pages/properties/propertyRentalUnitFilterModel";
import type { Unit } from "../../client/src/pages/properties/property-rental/types";
import { defined } from "@shared/defined";

const units = [
  {
    id: 1,
    unitNumber: "A10",
    dimensions: null,
    size: "100 m²",
    contract: { id: 11, tenantName: "Hassan", currency: "USD" },
    outstanding: 80,
  },
  { id: 2, unitNumber: "A2", dimensions: "50 × 10", contract: null, outstanding: 0 },
  {
    id: 3,
    unitNumber: "B2",
    dimensions: null,
    size: "100 m²",
    contract: { id: 13, tenantName: "HASSAN", currency: "ZMW" },
    outstanding: 1200,
    isShared: true,
  },
  {
    id: 4,
    unitNumber: "B15",
    dimensions: null,
    size: "100 m²",
    contract: { id: 14, tenantName: "Hassan", currency: "USD" },
    outstanding: 80,
    isInternalLeaseProjection: true,
  },
] as Unit[];
const groups: Array<[string, Unit[]]> = [
  ["A", units.slice(0, 2)],
  ["B", units.slice(2)],
];
const contract = createColumnHeaderContract(propertyRentalHeaderFields, propertyRentalHeaderKinds);

describe("Properties rental-unit filters", () => {
  it("selects scoped display fields and leaves amounts and original location groups unchanged", () => {
    const state = defined(
      contract.parse(
        '{"filters":{},"conditions":{"dimensions":{"operator":"equals","value":"100 M²"},"tenant":{"operator":"equals","value":"hassan"}},"sort":{"field":"unit","direction":"desc"}}'
      ),
      "state"
    );
    const rows = applyLoadedColumnHeaders(units, state, propertyRentalHeaderValues, propertyRentalHeaderKinds);
    expect(retainRentalGroups(groups, rows).map(([location, matches]) => [location, matches.map((u) => u.id)])).toEqual(
      [
        ["A", [1]],
        ["B", [4, 3]],
      ]
    );
    expect(eligibleRentalContracts(rows).map((u) => u.id)).toEqual([1]);
    expect(units.map((u) => u.outstanding)).toEqual([80, 0, 1200, 80]);
    expect(groups[0][1].map((u) => u.id)).toEqual([1, 2]);
    expect(contract.parse('{"filters":{},"conditions":{"outstanding":{"operator":"gte","value":"5"}}}')).toBeNull();
  });

  it("distinguishes vacancies from named tenants and excludes them from bulk payment", () => {
    const state = defined(contract.parse('{"filters":{"tenant":{"mode":"include","values":[null]}}}'), "state");
    const rows = applyLoadedColumnHeaders(units, state, propertyRentalHeaderValues, propertyRentalHeaderKinds);
    expect(rows.map((u) => u.id)).toEqual([2]);
    expect(eligibleRentalContracts(rows)).toEqual([]);
  });
});
