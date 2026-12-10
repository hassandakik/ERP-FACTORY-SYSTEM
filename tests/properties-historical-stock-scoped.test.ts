import { describe, expect, it } from "vitest";
import { intercompanyAuditEvents, stockCategories, stockItemCodeAliases, stockItems } from "@shared/schema";
import type { DbTransaction } from "../server/db";
import { sourceStockIds } from "../server/services/intercompany/payment-core/applyHistoricalOtwStockMetadata";
import {
  groupHistoricalStockConflicts,
  historicalStockAssignments,
} from "../server/services/intercompany/payment-core/historicalOtwStockMapping";
import { planScopedHistoricalStock } from "../server/services/intercompany/payment-core/planScopedHistoricalStock";

const original = (id: number, companyId: number, name: string, stockGroupId: number) => ({
  id,
  companyId,
  name,
  stockGroupId,
  code: "0007",
  active: true,
  deletedAt: null,
  uom: "BALE",
});
const input = {
  stockCatalog: [original(5, 11, "Cotton", 29), original(6, 12, "Poly", 30)],
  stockGroups: [
    { id: 29, companyId: 11, code: "W", name: "Winter", active: true, deletedAt: null },
    { id: 30, companyId: 12, code: "W", name: "Wool", active: true, deletedAt: null },
  ],
  stockAliases: [
    { companyId: 11, stockItemId: 5, aliasCode: "000-A" },
    { companyId: 12, stockItemId: 6, aliasCode: "000-A" },
  ],
  lines: [
    { line: { id: 53, poId: 8, stockItemId: 5, itemName: "Original OTW description" } },
    { line: { id: 54, poId: 9, stockItemId: 6, itemName: "Other OTW description" } },
  ],
};
const claims = () => [
  ...historicalStockAssignments(input, 8, 11, 10, new Map(), true),
  ...historicalStockAssignments(input, 9, 12, 10, new Map(), true),
];
describe("source-qualified Properties stock identity", () => {
  it("keeps both genuine variants separate with identical original barcodes but no global aliases", () => {
    const rows = claims();
    expect(groupHistoricalStockConflicts(rows, true)).toEqual([5, 6]);
    const plan = [...planScopedHistoricalStock(input, 10, rows).values()];
    expect(groupHistoricalStockConflicts(plan, true)).toEqual([]);
    expect(plan.map((p) => [p.code, p.group?.code, p.aliases])).toEqual([
      ["IC-HIST-11-5", "IC-HIST-G-11-29", []],
      ["IC-HIST-12-6", "IC-HIST-G-12-30", []],
    ]);
    expect(plan.map((p) => [p.scopedIdentity?.code, p.scopedIdentity?.aliases, p.scopedIdentity?.group?.name])).toEqual(
      [
        ["0007", ["000-A"], "Winter"],
        ["0007", ["000-A"], "Wool"],
      ]
    );
    expect(plan[0].originalItemName).toBe("Original OTW description");
    expect([...planScopedHistoricalStock(input, 10, [...rows].reverse()).values()].reverse()).toEqual(plan);
  });
  it("fails the whole conflicting split if a generated key was already reserved", () => {
    const rows = claims();
    const data = {
      ...input,
      stockCatalog: [...input.stockCatalog, { ...original(999, 10, "Unrelated", 99), code: "IC-HIST-12-6" }],
    };
    expect(planScopedHistoricalStock(data, 10, rows).size).toBe(0);
    expect(groupHistoricalStockConflicts(rows, true)).toEqual([5, 6]);
  });
  it("hands off a zero-opening Properties item and one append-only proof, without creating a scan alias", async () => {
    const a = {
      ...planScopedHistoricalStock(input, 10, claims()).get(53)!,
      group: null,
      category: "Verified category",
    };
    const writes: Array<{ table: unknown; data: Record<string, unknown> }> = [];
    let created: Record<string, unknown> | undefined;
    const scopeStatements: unknown[] = [];
    const tx = {
      // The real transaction company-scope guard pins app.current_company_id.
      execute: async (statement: unknown) => {
        scopeStatements.push(statement);
        return { rows: [] };
      },
      select: () => ({
        from: (table: unknown) => ({
          where: () => {
            const pending = Promise.resolve([] as unknown[]);
            return Object.assign(pending, { for: async () => (table === stockItems && created ? [created] : []) });
          },
        }),
      }),
      insert: (table: unknown) => ({
        values: (data: Record<string, unknown>) => {
          writes.push({ table, data });
          if (table === stockItems) created = { ...data, id: 987, deletedAt: null };
          return { returning: async () => [{ id: table === stockItems ? 987 : 45 }] };
        },
      }),
    } as unknown as DbTransaction;
    const cache = {
      created: new Map<string, number>(),
      groups: new Map<string, number>(),
      aliases: new Map<string, number>(),
    };
    expect(await sourceStockIds(tx, [a, { ...a, originalPoLineId: 67 }], 10, cache)).toEqual(
      new Map([
        [53, 987],
        [67, 987],
      ])
    );
    expect(scopeStatements.length).toBeGreaterThanOrEqual(1);
    expect(JSON.stringify(scopeStatements[0])).toContain("app.current_company_id");
    expect(JSON.stringify(scopeStatements[0])).toContain('"10"');
    expect(writes.filter((row) => row.table === stockCategories)).toHaveLength(1);
    expect(writes.filter((row) => row.table === stockItems)).toEqual([
      {
        table: stockItems,
        data: expect.objectContaining({
          code: "IC-HIST-11-5",
          name: "Cotton",
          categoryId: 45,
          openingQty: "0",
          openingRate: "0",
          openingValue: "0",
        }),
      },
    ]);
    expect(writes.filter((row) => row.table === stockItemCodeAliases)).toEqual([]);
    expect(writes.filter((row) => row.table === intercompanyAuditEvents)).toEqual([
      {
        table: intercompanyAuditEvents,
        data: expect.objectContaining({
          sourceCompanyId: 10,
          eventKey: "properties-historical-stock:v1:10:11:5",
          payload: expect.objectContaining({
            original: expect.objectContaining({ code: "0007", aliases: ["000-A"], category: "Verified category" }),
            propertiesStockItemId: 987,
          }),
        }),
      },
    ]);
  });
});
