import { describe, expect, it } from "vitest";
import { applyLoadedColumnHeaders, loadedColumnFacet, searchLoadedColumnFacet } from "../../shared/loadedColumnHeaders";
import {
  trackingColumnContract,
  trackingColumnFields,
  trackingColumnKinds,
  trackingColumnValues,
} from "../../shared/trackingColumnHeaders";
import { defined } from "@shared/defined";

const rows = [
  { containerNumber: "T2", trackingLocation: "PORT", supplierCode: "EG", numberPlate: null, eta: "2028-02-29" },
  { containerNumber: "T11", trackingLocation: "ROAD", supplierCode: "EG", numberPlate: "T88", eta: "2028-03-01" },
  { containerNumber: "T20", trackingLocation: null, supplierCode: "AJ", numberPlate: "T90", eta: null },
];

describe("Tracking column headers", () => {
  it("allows all 20 displayed data fields but rejects undisplayed raw fields", () => {
    expect(trackingColumnFields).toEqual([
      "container",
      "supplier",
      "company",
      "shopName",
      "eta",
      "cost",
      "freight",
      "truck",
      "location",
      "borderDate",
      "maxOffload",
      "delayed",
      "docs",
      "docsSent",
      "transporter",
      "transportFee",
      "agent",
      "dutyFee",
      "notes",
      "blDocs",
    ]);
    expect(
      trackingColumnContract.parse('{"filters":{"transportFee":{"mode":"include","values":["0"]}}}')
    ).not.toBeNull();
    expect(trackingColumnContract.parse('{"filters":{},"sort":{"field":"grandTotal","direction":"desc"}}')).toBeNull();
  });
  it("combines headers, sorts truck identifiers naturally, and keeps blank values selectable", () => {
    const state = defined(
      trackingColumnContract.parse(
        '{"filters":{"supplier":{"mode":"include","values":["EG"]},"location":{"mode":"exclude","values":["ROAD"]}},"sort":{"field":"container","direction":"desc"}}'
      ),
      "state"
    );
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
  const state = defined(
    trackingColumnContract.parse(
      JSON.stringify({
        filters: {},
        conditions: {
          supplier: { operator: "contains", value: "eg" },
          eta: { operator: "between", value: "2028-02-29", end: "2028-03-01" },
        },
        sort: { field: "eta", direction: "desc" },
      })
    ),
    "state"
  );
  expect(
    applyLoadedColumnHeaders(rows, state, trackingColumnValues, trackingColumnKinds).map((row) => row.containerNumber)
  ).toEqual(["T11", "T2"]);
  expect(loadedColumnFacet(rows, state, trackingColumnValues, "eta", trackingColumnKinds)).toEqual([
    "2028-02-29",
    "2028-03-01",
  ]);
  const blank = defined(
    trackingColumnContract.parse('{"filters":{"eta":{"mode":"include","values":[null]}}}'),
    "blank"
  );
  expect(applyLoadedColumnHeaders(rows, blank, trackingColumnValues, trackingColumnKinds)).toEqual([rows[2]]);
  expect(trackingColumnValues.eta({ ...rows[0], eta: "2028-02-29T23:00:00-07:00" })).toBeNull();
});

it("rejects impossible dates and non-allowlisted conditions", () => {
  for (const criteria of [
    { eta: { operator: "equals", value: "2026-02-29" } },
    { eta: { operator: "contains", value: "2028" } },
    { container: { operator: "between", value: "2", end: "5" } },
    { dutyFee: { operator: "contains", value: "5" } },
    { trackingError: { operator: "equals", value: "5" } },
  ]) {
    expect(trackingColumnContract.parse(JSON.stringify({ filters: {}, conditions: criteria }))).toBeNull();
  }
});

it("filters and sorts the added columns across the entire row set using typed values", () => {
  const data = [
    {
      containerNumber: "A",
      companyName: "LUBUMBASHI",
      shopName: "Hadi #1",
      grandTotal: "100.00",
      poFreight: "0",
      daysDelayed: 0,
      docReceived: false,
      maxOffloadDate: null,
    },
    {
      containerNumber: "B",
      companyName: "LUBUMBASHI",
      shopName: "Hadi #2",
      grandTotal: "20.00",
      poFreight: "15",
      daysDelayed: 2,
      docReceived: true,
      maxOffloadDate: "2026-12-15",
      transporter: "FARHAT",
      transportFee: "12000",
      agent: "NCA",
      dutyFee: "8000",
      docsSentDate: "2026-12-10",
      borderDate: "2026-12-04",
      trackingDescription: "Ready",
      blDocs: "BL-1",
    },
    { containerNumber: "C", companyName: "KINSHASA", grandTotal: "9", docReceived: true },
  ];
  const state = defined(
    trackingColumnContract.parse(
      JSON.stringify({
        filters: { company: { mode: "include", values: ["LUBUMBASHI"] } },
        conditions: { cost: { operator: "gte", value: "20" } },
        sort: { field: "cost", direction: "asc" },
      })
    ),
    "state"
  );
  expect(
    applyLoadedColumnHeaders(data, state, trackingColumnValues, trackingColumnKinds).map((row) => row.containerNumber)
  ).toEqual(["B", "A"]);
  expect(loadedColumnFacet(data, state, trackingColumnValues, "freight", trackingColumnKinds)).toEqual(["15", null]);
  expect(loadedColumnFacet(data, state, trackingColumnValues, "docs", trackingColumnKinds)).toEqual([
    "Missing",
    "Received",
  ]);
  expect(trackingColumnValues.delayed(data[0])).toBeNull();
  expect(trackingColumnValues.maxOffload(data[1])).toBe("2026-12-15");
  expect(trackingColumnValues.dutyFee(data[1])).toBe("8000");
  expect(trackingColumnValues.notes(data[1])).toBe("Ready");
  expect(trackingColumnValues.blDocs(data[1])).toBe("BL-1");
});
