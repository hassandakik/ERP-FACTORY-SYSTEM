import { describe, expect, it } from "vitest";
import {
  groupHistoricalStockConflicts,
  historicalStockAssignments,
} from "../server/services/intercompany/payment-core/historicalOtwStockMapping";

const item = (
  id: number,
  companyId: number,
  code: string,
  name = "3AP Baby Beding 40 KGS",
  stockGroupId: number | null = null,
) => ({
  id,
  companyId,
  code,
  name,
  stockGroupId,
  uom: "BL",
  active: true,
  deletedAt: null,
});
const group = (id: number, companyId: number, code = "3AP", name = "3AP") => ({
  id,
  companyId,
  code,
  name,
  active: true,
  deletedAt: null,
});
const alias = (companyId: number, stockItemId: number, aliasCode: string) => ({
  companyId,
  stockItemId,
  aliasCode,
});
function fixture() {
  return {
    stockCatalog: [item(5367, 8, "EG11824", undefined, 3)],
    stockGroups: [group(3, 8)],
    stockAliases: [
      alias(8, 5367, "3AP-A001"),
      alias(8, 5367, "001"),
      alias(7, 5367, "WRONG-COMPANY"),
    ],
    lines: [
      {
        line: {
          id: 41,
          poId: 10,
          stockItemId: 5367,
          itemName: "Original invoice description",
        },
      },
    ],
  };
}

describe("historical original codes, groups and aliases", () => {
  it("preserves the EG code and destination ID independently of 3AP name and group", () => {
    const d = fixture();
    expect(historicalStockAssignments(d, 10, 8, 13)[0]).toMatchObject({
      erpStockItemId: 5367,
      originalPoLineId: 41,
      originalItemName: "Original invoice description",
      propertiesStockItemId: null,
      code: "EG11824",
      name: "3AP Baby Beding 40 KGS",
      aliases: ["001", "3AP-A001"],
      group: { code: "3AP", name: "3AP" },
    });
    expect(d.stockCatalog[0].code).toBe("EG11824");
  });

  it("reuses a verified existing Properties item and keeps the ERP original as an alias", () => {
    const d = fixture();
    d.stockCatalog.push(item(99, 13, "3AP11824", undefined, 31));
    d.stockGroups.push(group(31, 13));
    const map = new Map([
      [
        5367,
        {
          action: "existing" as const,
          targetStockItemId: 99,
          sourceStockItemId: 5367,
          evidence: "Verified same article",
        },
      ],
    ]);
    expect(historicalStockAssignments(d, 10, 8, 13, map)[0]).toMatchObject({
      propertiesStockItemId: 99,
      code: "3AP11824",
      aliases: ["001", "3AP-A001", "EG11824"],
    });
  });

  it("holds an alias occupied by any other Properties item or primary code", () => {
    const d = fixture();
    d.stockCatalog.push(item(99, 13, "001", "Other"));
    expect(() => historicalStockAssignments(d, 10, 8, 13)).toThrow(
      "Properties code or alias conflicts with 001",
    );
    const e = fixture();
    e.stockAliases.push(alias(13, 99, "3ap-a001"));
    expect(() => historicalStockAssignments(e, 10, 8, 13)).toThrow(
      "Properties code or alias conflicts",
    );
  });

  it("holds mismatched group labels and rejects any generated HST override", () => {
    const d = fixture();
    d.stockGroups.push(group(31, 13, "3AP", "Different group"));
    expect(() => historicalStockAssignments(d, 10, 8, 13)).toThrow(
      "Properties stock group conflicts",
    );
    const map = new Map([
      [
        5367,
        {
          action: "create" as const,
          sourceStockItemId: 5367,
          code: "HST-8-5367-EG11824",
          name: "3AP Baby Beding 40 KGS",
          evidence: "Legacy demo selection",
        },
      ],
    ]);
    expect(() => historicalStockAssignments(fixture(), 10, 8, 13, map)).toThrow(
      "must keep its original stock code",
    );
  });

  it("holds cross-company alias/primary clashes in the complete plan", () => {
    const [planned] = historicalStockAssignments(fixture(), 10, 8, 13);
    const second = {
      ...planned,
      erpStockItemId: 23,
      erpCompanyId: 19,
      code: "3ap-a001",
      name: "Other",
      aliases: [],
    };
    expect(groupHistoricalStockConflicts([planned, second])).toEqual([
      23, 5367,
    ]);
    expect(
      groupHistoricalStockConflicts([
        planned,
        { ...planned, erpStockItemId: 24, erpCompanyId: 19, aliases: ["NEW"] },
      ]),
    ).toEqual([]);
  });

  it("does not merge the same primary code when the article names or units differ", () => {
    const [planned] = historicalStockAssignments(fixture(), 10, 8, 13);
    const other = {
      ...planned,
      erpStockItemId: 23,
      erpCompanyId: 19,
      name: "Other",
      uom: "KG",
      aliases: [],
    };
    expect(groupHistoricalStockConflicts([planned, other])).toEqual([23, 5367]);
  });
});
