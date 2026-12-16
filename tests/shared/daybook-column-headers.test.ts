import { describe, expect, it } from "vitest";
import { daybookColumnContract } from "@shared/daybookColumnHeaders";
import { daybookHeaderOrder, daybookHeaderWhere } from "../../server/routes/voucher/daybookColumnFilterSql";
import { defined } from "@shared/defined";

describe("ERP and Properties Daybook column contract", () => {
  it("binds mixed-row conditions without interpolating user values", () => {
    const headers = defined(
      daybookColumnContract.parse(
        JSON.stringify({
          filters: { type: { mode: "include", values: ["Receipt", "Offload"] } },
          conditions: {
            description: { operator: "contains", value: "50% Depot_" },
            amount: { operator: "between", value: "-10.5", end: "25" },
            date: { operator: "gte", value: "2026-12-01" },
          },
          sort: { field: "amount", direction: "desc" },
        })
      ),
      "headers"
    );
    const values: unknown[] = [];
    const where = daybookHeaderWhere(headers, (value) => `$${values.push(value)}`);
    expect(where).not.toContain("50% Depot_");
    expect(where).toContain("payload->>'containerNumber'");
    expect(where).toContain("::numeric BETWEEN");
    expect(where).toContain("ESCAPE '\\'");
    expect(values).toEqual(["2026-12-01", ["Receipt", "Offload"], "50\\% depot\\_", "-10.5", "25"]);
    expect(daybookHeaderOrder(headers)).toMatchObject({ direction: "DESC" });
  });

  it("escapes percent, underscore and backslash in literal Contains rules", () => {
    const headers = defined(
      daybookColumnContract.parse(
        '{"filters":{},"conditions":{"description":{"operator":"contains","value":"50%_\\\\path"}}}'
      ),
      "headers"
    );
    const values: unknown[] = [];
    const where = daybookHeaderWhere(headers, (value) => `$${values.push(value)}`);
    expect(where).toContain("LIKE ('%' || $1 || '%') ESCAPE '\\'");
    expect(values).toEqual(["50\\%\\_\\\\path"]);
  });

  it("binds literal Equals punctuation without LIKE escaping and uses strict numeric predicates", () => {
    const headers = defined(
      daybookColumnContract.parse(
        JSON.stringify({
          filters: {},
          conditions: {
            description: { operator: "equals", value: "REF_100%\\\\path" },
            amount: { operator: "gt", value: "0" },
          },
        })
      ),
      "headers"
    );
    const values: unknown[] = [];
    const where = daybookHeaderWhere(headers, (value) => "$" + values.push(value));
    expect(where).not.toContain("LIKE");
    expect(where).toContain("::numeric > $2");
    expect(values).toEqual(["ref_100%\\\\path", "0"]);
  });

  it("keeps blanks when excluding named values and ignores a facet's own rule", () => {
    const headers = defined(
      daybookColumnContract.parse(
        '{"filters":{"description":{"mode":"exclude","values":["Internal"]},"type":{"mode":"include","values":["Receipt"]}}}'
      ),
      "headers"
    );
    const values: unknown[] = [];
    const where = daybookHeaderWhere(headers, (value) => `$${values.push(value)}`);
    expect(where).toContain("NOT COALESCE");
    const facetValues: unknown[] = [];
    const facet = daybookHeaderWhere(headers, (value) => `$${facetValues.push(value)}`, "description");
    expect(facet).not.toContain("Internal");
    expect(facetValues).toEqual([["Receipt"]]);
  });
});
