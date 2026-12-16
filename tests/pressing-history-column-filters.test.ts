import { describe, expect, it } from "vitest";
import { applyLoadedColumnHeaders, loadedColumnFacet } from "../shared/loadedColumnHeaders";
import {
  pressingHistoryContract,
  pressingHistoryKinds,
  pressingHistoryTime,
  pressingHistoryValues,
} from "../shared/pressingHistoryColumnFilters";
import { defined } from "@shared/defined";

describe("Complete pressing history header rules", () => {
  it("filters and sorts all 1,205 source rows before selecting a visible page", () => {
    const rows = Array.from({ length: 1205 }, (_, id) => ({
      referenceNumber: "REF-" + id,
      articleCode: id === 1204 ? "001" : "002",
      productName: id % 2 === 0 ? "Shirts" : "Jeans",
      operatorName: "Worker",
      weightKg: id + 1,
    }));
    const contract = pressingHistoryContract("detailed");
    const rules = defined(
      contract.parse(
        JSON.stringify({
          filters: { articleCode: { mode: "include", values: ["001"] } },
          conditions: { weightKg: { operator: "gte", value: "1200" } },
          sort: { field: "weightKg", direction: "desc" },
        })
      ),
      "rules"
    );
    expect(applyLoadedColumnHeaders(rows, rules, pressingHistoryValues, pressingHistoryKinds)).toEqual([rows[1204]]);
    expect(loadedColumnFacet(rows, rules, pressingHistoryValues, "articleCode", pressingHistoryKinds)).toEqual([
      "001",
      "002",
    ]);
  });
  it("retains blanks, literal equals and mode-specific authorization", () => {
    const contract = pressingHistoryContract("detailed");
    const rows = [
      { referenceNumber: "a%b", productName: null },
      { referenceNumber: "axb", productName: "shirts" },
    ];
    const rules = defined(
      contract.parse(
        '{"filters":{"productName":{"mode":"include","values":[null]}},"conditions":{"referenceNumber":{"operator":"equals","value":"a%b"}}}'
      ),
      "rules"
    );
    expect(applyLoadedColumnHeaders(rows, rules, pressingHistoryValues, pressingHistoryKinds)).toEqual([rows[0]]);
    expect(
      pressingHistoryContract("condensed").parse('{"filters":{"referenceNumber":{"mode":"include","values":["a"]}}}')
    ).toBeNull();
    expect(contract.parse('{"filters":{"bales":{"mode":"include","values":["1"]}}}')).toBeNull();
  });
  it("uses Beirut local calendar dates and seconds", () => {
    expect(pressingHistoryTime("2026-10-27T22:30:01Z")).toBe("2026-10-28 00:30:01");
    expect(pressingHistoryTime("2026-07-28T08:20:13Z")).toBe("2026-07-28 11:20:13");
    expect(pressingHistoryTime("invalid")).toBeNull();
  });
});
