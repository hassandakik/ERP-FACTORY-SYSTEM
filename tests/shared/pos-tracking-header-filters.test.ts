import { describe, expect, it } from "vitest";
import { applyLoadedColumnHeaders, loadedColumnFacet } from "../../shared/loadedColumnHeaders";
import {
  assertCompletePosContainerData,
  onlyVisiblePosTrackingHeaders,
  posTrackingHeaderContract as contract,
  posTrackingHeaderValues,
  posTrackingKinds,
} from "../../client/src/pages/pos/posTrackingHeaderFilters";
import { COLUMN_DEFS, type PosContainerRow } from "../../client/src/pages/pos/usePOSContainerTrackingStateHelpers";
import { defined } from "@shared/defined";

const rows = [
  {
    id: 1,
    containerNumber: "AB1",
    supplierCode: "EG",
    status: "At Port",
    eta: "2028-02-29",
    portDepartureDate: "2028-02-20",
    docReceived: true,
    docsSentDate: null,
  },
  {
    id: 2,
    containerNumber: "AB2",
    supplierCode: null,
    supplierName: "Eg Export",
    status: "In Transit",
    eta: "2028-03-01",
    portDepartureDate: "2028-02-27",
    docReceived: true,
    docsSentDate: "2028-02-29",
  },
  {
    id: 3,
    containerNumber: "AB3",
    supplierCode: "MJS",
    status: "At Port",
    eta: null,
    portDepartureDate: null,
    docReceived: false,
    docsSentDate: null,
  },
] as PosContainerRow[];
const values = posTrackingHeaderValues("2028-03-01");

describe("POS Tracking header rules", () => {
  it("supports every visible operational column without permitting unrelated fields", () => {
    expect(Object.keys(posTrackingKinds)).toEqual(COLUMN_DEFS.map(({ key }) => key));
    expect(contract.parse('{"filters":{},"conditions":{"cost":{"operator":"equals","value":"100"}}}')).toBeNull();
    expect(contract.parse('{"filters":{},"conditions":{"eta":{"operator":"equals","value":"2026-02-29"}}}')).toBeNull();
  });

  it("combines actual text, calendar dates and the same derived days shown by the table", () => {
    const query = defined(
      contract.parse(
        '{"filters":{"docs":{"mode":"include","values":["Received"]}},"conditions":{"eta":{"operator":"between","value":"2028-02-29","end":"2028-03-01"},"supplier":{"operator":"contains","value":"eG"},"daysSinceDeparture":{"operator":"gte","value":"3"}},"sort":{"field":"daysSinceDeparture","direction":"asc"}}'
      ),
      "query"
    );
    const result = applyLoadedColumnHeaders(rows, query, values, posTrackingKinds);
    expect(result.map((row) => row.id)).toEqual([2, 1]);
    expect(loadedColumnFacet(rows, query, values, "eta", posTrackingKinds)).toEqual(["2028-02-29", "2028-03-01"]);
    const blanks = defined(contract.parse('{"filters":{"docsSent":{"mode":"include","values":[null]}}}'), "blanks");
    expect(applyLoadedColumnHeaders(rows, blanks, values, posTrackingKinds).map((row) => row.id)).toEqual([1, 3]);
  });

  it("does not apply hidden columns and rejects incomplete or mismatched response scope", () => {
    const query = defined(
      contract.parse(
        '{"filters":{"truck":{"mode":"exclude","values":[null]}},"conditions":{"supplier":{"operator":"contains","value":"EG"}},"sort":{"field":"eta","direction":"desc"}}'
      ),
      "query"
    );
    const visible = onlyVisiblePosTrackingHeaders(query, new Set(["container", "supplier"]));
    expect(visible.filters).toEqual({});
    expect(visible.sort).toBeUndefined();
    expect(visible.conditions).toHaveProperty("supplier");
    const data = { assignedLocation: { id: 8, name: "Shop" }, containers: rows, total: 3 };
    expect(assertCompletePosContainerData(data, 8)).toBe(data);
    expect(() => assertCompletePosContainerData({ ...data, total: 4 }, 8)).toThrow("complete container list");
    expect(() => assertCompletePosContainerData(data, 7)).toThrow("assigned location");
    expect(() => assertCompletePosContainerData({ ...data, containers: [rows[0], rows[0], rows[1]] }, 8)).toThrow(
      "complete container list"
    );
  });
});
