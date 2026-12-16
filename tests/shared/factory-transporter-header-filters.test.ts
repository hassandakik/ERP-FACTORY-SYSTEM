import { describe, expect, it } from "vitest";
import { createColumnHeaderContract } from "../../shared/columnHeaderFilters";
import { applyLoadedColumnHeaders, loadedColumnFacet } from "../../shared/loadedColumnHeaders";
import {
  readFactoryTransporterDirectory,
  transporterFields,
  transporterKinds,
  transporterValues,
} from "../../client/src/pages/factory/transporters/factoryTransporterFilterModel";
import { defined } from "@shared/defined";

const fixture = [
  {
    id: 1,
    companyId: 2,
    name: "Transport 100%",
    phone: "001",
    totalCharged: 50,
    totalPaid: 12.5,
    outstanding: 37.5,
    notes: "private",
  },
  {
    id: 2,
    companyId: 2,
    name: "Transport 100% East",
    phone: null,
    totalCharged: 22,
    totalPaid: 31.25,
    outstanding: -9.25,
  },
  { id: 3, companyId: 2, name: "Other", phone: "", totalCharged: 19, totalPaid: 20, outstanding: -1 },
];
const contract = createColumnHeaderContract(transporterFields, transporterKinds);

describe("Factory transporter directory filters", () => {
  it("refuses mismatched company, page-shaped and duplicate rows; removes internal fields", () => {
    expect(readFactoryTransporterDirectory(fixture, 1)).toBeNull();
    expect(readFactoryTransporterDirectory({ items: fixture, nextCursor: "next" }, 2)).toBeNull();
    expect(readFactoryTransporterDirectory([...fixture, fixture[0]], 2)).toBeNull();
    expect(readFactoryTransporterDirectory([{ ...fixture[0], outstanding: "37.5" }], 2)).toBeNull();
    const rows = defined(readFactoryTransporterDirectory(fixture, 2), "rows");
    expect(rows[0]).not.toHaveProperty("notes");
    expect(rows[0]).not.toHaveProperty("companyId");
    expect(rows[0].phone).toBe("001");
  });

  it("uses literal text, blanks, and signed numeric balances without modifying the accounting values", () => {
    const rows = defined(readFactoryTransporterDirectory(fixture, 2), "rows");
    const state = defined(
      contract.parse(
        '{"filters":{"phone":{"mode":"include","values":[null]}},"conditions":{"name":{"operator":"contains","value":"100%"},"outstanding":{"operator":"lte","value":"-1"}},"sort":{"field":"outstanding","direction":"asc"}}'
      ),
      "state"
    );
    const filtered = applyLoadedColumnHeaders(rows, state, transporterValues, transporterKinds);
    expect(filtered.map((row) => [row.id, row.totalPaid, row.outstanding])).toEqual([[2, 31.25, -9.25]]);
    expect(loadedColumnFacet(rows, state, transporterValues, "outstanding", transporterKinds)).toEqual(["-9.25"]);
    expect(rows.reduce((total, row) => total + row.totalPaid, 0)).toBe(63.75);
  });
});
