import assert from "node:assert/strict";
import test from "node:test";
import { companyStockRows } from "../client/src/pages/location-inventory/companyStockRows.ts";

function stock(companyId, code, quantity, unit = "BL") {
  return {
    companyId,
    columns: [{ id: 4, name: "Depot" }],
    rows: [{ locationId: 4, itemId: 9, name: "Shirt " + companyId, code, unit, quantity }],
  };
}

test("same article and unit align across tenants without merging identical depot names or IDs", () => {
  const rows = companyStockRows([stock(1, "001", "4"), stock(2, "001", "-4")]);
  assert.equal(rows.length, 1);
  assert.deepEqual([...rows[0].names], ["Shirt 1", "Shirt 2"]);
  assert.deepEqual(
    [...rows[0].quantities],
    [
      ["1/4", 4],
      ["2/4", -4],
    ]
  );
});

test("blank codes, leading zeros and different units never collapse distinct stock", () => {
  const rows = companyStockRows([
    stock(1, "", "1"),
    stock(2, null, "2"),
    stock(3, "001", "3"),
    stock(4, "1", "4"),
    stock(5, "001", "5", "KG"),
  ]);
  assert.equal(rows.length, 5);
});

test("keeps actual zero stock, adds repeated lines, and excludes unselected companies", () => {
  const company = stock(2, "A", "3");
  company.rows.push({ ...company.rows[0], quantity: "-3" });
  const [row] = companyStockRows([company]);
  assert.deepEqual([...row.quantities], [["2/4", 0]]);
  assert.deepEqual(companyStockRows([]), []);
});
