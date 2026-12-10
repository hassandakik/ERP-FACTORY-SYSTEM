import { describe, expect, it } from "vitest";
import { applyLoadedColumnHeaders, loadedColumnFacet, searchLoadedColumnFacet } from "../../shared/loadedColumnHeaders";
import {
  trackingColumnContract,
  trackingColumnFields,
  trackingColumnKinds,
  trackingColumnValues,
} from "../../shared/trackingColumnHeaders";

const rows = [
  { containerNumber: "T2", trackingLocation: "PORT", supplierCode: "EG", numberPlate: null, eta: "2028-02-29" },
  { containerNumber: "T11", trackingLocation: "ROAD", supplierCode: "EG", numberPlate: "T88", eta: "2028-03-01" },
  { containerNumber: "T20", trackingLocation: null, supplierCode: "AJ", numberPlate: "T90", eta: null },
];

describe("Tracking column headers", () => {
  it("allows visible non-financial fields, but rejects financial facets", () => {
    expect(trackingColumnFields).toEqual(["container","supplier","eta","truck","location","company","shop","border","maxOffload","delay","docs","docsSent","transporter","agent","notes","blDocs"]);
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

it("supports typed ETA and text conditions, sorts ISO dates in descending order, and facets blanks", () => {
  const state = trackingColumnContract.parse(
    JSON.stringify({
      filters: {},
      conditions: {
        supplier: { operator: "contains", value: "eg" },
        eta: { operator: "between", value: "2028-02-29", end: "2028-03-01" },
      },
      sort: { field: "eta", direction: "desc" },
    })
  )!;
  expect(
    applyLoadedColumnHeaders(rows, state, trackingColumnValues, trackingColumnKinds).map((row) => row.containerNumber)
  ).toEqual(["T11", "T2"]);
  expect(loadedColumnFacet(rows, state, trackingColumnValues, "eta", trackingColumnKinds)).toEqual([
    "2028-02-29",
    "2028-03-01",
  ]);
  const blank = trackingColumnContract.parse('{"filters":{"eta":{"mode":"include","values":[null]}}}')!;
  expect(applyLoadedColumnHeaders(rows, blank, trackingColumnValues, trackingColumnKinds)).toEqual([rows[2]]);
  expect(trackingColumnValues.eta({ ...rows[0], eta: "2028-02-29T23:00:00-07:00" })).toBeNull();
});

it("rejects impossible dates and non-allowlisted conditions", () => {
  for (const criteria of [
    { eta: { operator: "equals", value: "2026-02-29" } },
    { eta: { operator: "contains", value: "2028" } },
    { container: { operator: "between", value: "2", end: "5" } },
    { dutyFee: { operator: "equals", value: "5" } },
  ]) {
    expect(trackingColumnContract.parse(JSON.stringify({ filters: {}, conditions: criteria }))).toBeNull();
  }
});

it("filters newly allowed operational fields before paging and distinguishes no delay from a positive delay", () => {
  const source = [
    { ...rows[0], companyName: "A", transporter: "FARHAT", daysDelayed: 5, docReceived: false },
    { ...rows[1], companyName: "A", transporter: "FARHAT", daysDelayed: 0, docReceived: true },
    { ...rows[2], companyName: "B", transporter: "TRH", daysDelayed: 7, docReceived: true },
  ];
  const state = trackingColumnContract.parse(JSON.stringify({
    filters: { company: { mode: "include", values: ["A"] }, docs: { mode: "include", values: ["No"] } },
    conditions: { delay: { operator: "gt", value: "3" } },
  }))!;
  expect(applyLoadedColumnHeaders(source, state, trackingColumnValues, trackingColumnKinds)).toEqual([source[0]]);
  expect(loadedColumnFacet(source, trackingColumnContract.empty, trackingColumnValues, "delay", trackingColumnKinds)).toEqual(["5", "7", null]);
  expect(trackingColumnContract.parse(JSON.stringify({ filters: {}, conditions: { dutyFee: { operator: "gt", value: "0" } } }))).toBeNull();
});
