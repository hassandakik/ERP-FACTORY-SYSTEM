import { expect, it } from "vitest";
import {
  planDestinationStockMapping,
  type StockIdentity,
} from "../server/services/intercompany/destinationStockMapping";
const dest: StockIdentity = {
  id: 25,
  companyId: 8,
  code: "EG84451",
  name: "3AP Football Cr 20 Kgs",
  uom: "BL",
  active: true,
  deletedAt: null,
  stockGroupId: 100,
};
const props: StockIdentity = {
  ...dest,
  id: 99,
  companyId: 13,
  name: "EG Football Cr 20 Kgs",
  stockGroupId: null,
};
const row = {
  containerNumber: "MRKU5395490",
  rowNum: 2,
  destinationCompanyId: 8,
  barcode: "EG84451",
  itemName: "",
};
const plan = (items: StockIdentity[], line = row, profile = true) =>
  planDestinationStockMapping({
    sourceCompanyId: 13,
    allowedDestinationIds: [8, 19],
    items,
    aliases: [],
    lines: [line],
    kinshasaEurogulfStockGroupId: profile ? 100 : undefined,
  });
it("plans a missing Properties source from the exact active Kinshasa 3AP item", () => {
  const p = plan([dest]);
  expect(p.sourceCreations).toEqual([
    {
      itemId: -1,
      destinationItemId: 25,
      code: "EG84451",
      name: "3AP Football Cr 20 Kgs",
      uom: "BL",
      aliases: [],
    },
  ]);
  expect(p.assignments[0]).toMatchObject({
    sourceItemId: -1,
    destinationItemId: 25,
  });
  expect(p.creations).toEqual([]);
});
it("continues to block untrusted supplier, stock group, inactive or ambiguous matches", () => {
  for (const fn of [
    () => plan([dest], row, false),
    () => plan([{ ...dest, stockGroupId: 120 }]),
    () => plan([{ ...dest, active: false }]),
    () => plan([dest, { ...dest, id: 26 }]),
    () => plan([dest], { ...row, destinationCompanyId: 19 }),
    () => plan([dest], { ...row, itemName: "Different product" }),
  ])
    expect(fn).toThrow();
});
it("reuses a verified EG/3AP match without renaming either existing article", () => {
  const p = plan([dest, props]);
  expect(p.assignments[0]).toMatchObject({
    sourceItemId: 99,
    destinationItemId: 25,
  });
  expect(p.sourceCreations).toEqual([]);
});
it("rejects a real name or unit mismatch and does not overwrite an existing source", () => {
  for (const o of [{ uom: "KG" }, { name: "EG Football Cr 50 Kgs" }, { active: false }])
    expect(() => plan([dest, { ...props, ...o }])).toThrow();
  expect(() => plan([dest, { ...props, code: "EG99999" }])).toThrow();
});
it("seeds a verified alias once and retains the canonical ERP barcode", () => {
  const p = planDestinationStockMapping({
    sourceCompanyId: 13,
    allowedDestinationIds: [8],
    items: [dest],
    aliases: [{ companyId: 8, stockItemId: 25, aliasCode: "EG11111" }],
    kinshasaEurogulfStockGroupId: 100,
    lines: [row, { ...row, rowNum: 3, barcode: "EG11111" }],
  });
  expect(p.sourceCreations).toHaveLength(1);
  expect(p.sourceCreations[0]).toMatchObject({
    code: "EG84451",
    aliases: ["EG11111"],
  });
  expect(p.assignments.map((r) => r.sourceItemId)).toEqual([-1, -1]);
});
