import { describe, expect, it } from "vitest";
import type { ColumnHeaderFilters } from "@shared/columnHeaderFilters";
import { applyLoadedColumnHeaders } from "@shared/loadedColumnHeaders";
import type { ProductionRow } from "../factoryProductionTargetsModel";
import {
  buildProductionTargetFilterRows,
  productionTargetFields,
  productionTargetKinds,
  productionTargetValues,
  regroupProductionTargetRows,
} from "./productionTargetTableFilters";

const tr = (key: string) => key;
const worker = (id: number, overrides: Partial<ProductionRow> = {}): ProductionRow => ({
  personType: "worker",
  personId: id,
  name: "Worker " + id,
  code: null,
  category: "A",
  targetBales: 10,
  producedBales: 0,
  status: "Present",
  notes: "",
  active: true,
  ...overrides,
});
const team = worker(1, {
  linkGroupId: 5,
  displayMembers: [
    { personId: 1, name: "Ali", code: null, status: "Present", active: true },
    { personId: 2, name: "Hana", code: null, status: "Absent", active: true },
  ],
});
const groups = [
  { label: "A", rows: [team, worker(3, { producedBales: 12 })] },
  { label: "B", rows: [worker(4, { category: "B", targetBales: null, producedBales: null })] },
];
const notes = new Map([
  [1, "shared note"],
  [2, "shared note"],
]);

describe("production target column filters", () => {
  it("uses displayed linked rows and preserves team members when matching notes, name or status", () => {
    const rows = buildProductionTargetFilterRows(groups, notes, "daily", tr);
    expect(rows[0].cells).toMatchObject({
      person: "Ali / Hana",
      notes: "shared note",
      status: "present / absent",
      difference: "-10",
    });
    const filtered = applyLoadedColumnHeaders(
      rows,
      {
        filters: { notes: { mode: "include", values: ["shared note"] } },
        conditions: { person: { operator: "contains", value: "Hana" } },
      },
      productionTargetValues,
      productionTargetKinds
    );
    expect(regroupProductionTargetRows(filtered, groups)).toEqual([{ label: "A", rows: [team] }]);
    expect(groups[0].rows).toHaveLength(2);
  });
  it("uses numeric sorting and conditions without splitting category groups", () => {
    const rows = buildProductionTargetFilterRows(groups, notes, "daily", tr);
    const positiveDifference: ColumnHeaderFilters<ReturnType<typeof productionTargetFields>[number]> = {
      filters: {},
      conditions: { difference: { operator: "gt", value: "0" } },
      sort: { field: "produced", direction: "desc" },
    };
    const filtered = applyLoadedColumnHeaders(rows, positiveDifference, productionTargetValues, productionTargetKinds);
    expect(filtered.map((r) => r.row.personId)).toEqual([3]);
    const sorted = applyLoadedColumnHeaders(
      rows,
      { filters: {}, sort: { field: "produced", direction: "desc" } },
      productionTargetValues,
      productionTargetKinds
    );
    expect(regroupProductionTargetRows(sorted, groups, "produced").map((g) => g.rows.map((r) => r.personId))).toEqual([
      [3, 1],
      [4],
    ]);
    expect(rows[2].cells).toMatchObject({ target: null, produced: "0", difference: null, notes: null });
  });
  it("uses absence-adjusted period difference and removes notes outside daily view", () => {
    const rows = buildProductionTargetFilterRows(
      [
        {
          label: "A",
          rows: [
            worker(1, { targetBales: 20, producedBales: 12, absentTargetBales: 10, absentDays: 1, periodDays: 2 }),
            worker(2, { missingTargetDays: 1 }),
          ],
        },
      ],
      notes,
      "weekly",
      tr
    );
    expect(rows[0].cells).toMatchObject({ target: "20", difference: "2", status: "absent 1/2", notes: null });
    expect(rows[1].cells.difference).toBeNull();
    expect(productionTargetFields("weekly")).not.toContain("notes");
    expect(productionTargetFields("daily")).toContain("notes");
  });
});
