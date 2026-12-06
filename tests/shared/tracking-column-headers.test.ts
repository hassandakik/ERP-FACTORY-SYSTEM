import { describe, expect, it } from "vitest";
import { applyLoadedColumnHeaders, loadedColumnFacet, searchLoadedColumnFacet } from "../../shared/loadedColumnHeaders";
import { trackingColumnContract, trackingColumnFields, trackingColumnValues } from "../../shared/trackingColumnHeaders";

const rows = [
  { containerNumber: "T2", trackingLocation: "PORT", supplierCode: "EG", numberPlate: null },
  { containerNumber: "T11", trackingLocation: "ROAD", supplierCode: "EG", numberPlate: "T88" },
  { containerNumber: "T20", trackingLocation: null, supplierCode: "AJ", numberPlate: "T90" },
];

describe("Tracking column headers", () => {
  it("limits header values to four non-financial fields", () => {
    expect(trackingColumnFields).toEqual(["container", "supplier", "truck", "location"]);
    expect(trackingColumnContract.parse('{"filters":{"transportFee":{"mode":"include","values":["0"]}}}')).toBeNull();
    expect(trackingColumnContract.parse('{"filters":{},"sort":{"field":"grandTotal","direction":"desc"}}')).toBeNull();
  });
  it("combines headers, sorts truck identifiers naturally, and keeps blank values selectable", () => {
    const state = trackingColumnContract.parse(
      '{"filters":{"supplier":{"mode":"include","values":["EG"]},"location":{"mode":"exclude","values":["ROAD"]}},"sort":{"field":"container","direction":"desc"}}'
    )!;
    expect(applyLoadedColumnHeaders(rows, state, trackingColumnValues).map((row) => row.containerNumber)).toEqual([
      "T2",
    ]);
    expect(loadedColumnFacet(rows, state, trackingColumnValues, "location")).toEqual(["PORT", "ROAD"]);
    expect(
      searchLoadedColumnFacet(
        loadedColumnFacet(rows, trackingColumnContract.empty, trackingColumnValues, "location"),
        "blanks",
        0
      )
    ).toEqual({ values: [null], nextOffset: null });
  });
});
