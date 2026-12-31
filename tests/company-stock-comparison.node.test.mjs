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

import {
  matrixFactoryStock,
  matrixFactoryTotal,
} from "../client/src/pages/location-inventory/mhd/matrixFactoryStock.ts";

test("factory counts appear once for an article shared across companies and preserve ERP quantity", () => {
  const rows = companyStockRows(
    [stock(1, "001", "4"), stock(2, "001", "5"), stock(2, "002", "3")].map((s, i) => {
      if (i === 2) s.rows[0].itemId = 10;
      return s;
    })
  );
  const links = {
    1: { 9: { productId: 40, quantity: 8 } },
    2: { 9: { productId: 40, quantity: 8 }, 10: { productId: 41, quantity: 0 } },
  };
  const available = matrixFactoryStock(rows, links);
  assert.deepEqual(available.get(rows[0].key), { productId: 40, quantity: 8 });
  assert.deepEqual(available.get(rows[1].key), { productId: 41, quantity: 0 });
  assert.equal(
    [...rows[0].quantities.values()].reduce((a, b) => a + b, 0),
    9
  );
  assert.deepEqual(matrixFactoryTotal(rows, available), { quantity: 8, matched: 2, partial: false });
  assert.deepEqual(matrixFactoryTotal([rows[1]], available), { quantity: 0, matched: 1, partial: false });
});

test("conflicting aliases or units cannot count a factory product twice, even after filtering", () => {
  const rows = companyStockRows([stock(1, "A", "1"), stock(2, "B", "1"), stock(3, "C", "1"), stock(4, "D", "1")]);
  const counts = matrixFactoryStock(rows, {
    1: { 9: { productId: 40, quantity: 8 } },
    2: { 9: { productId: 40, quantity: 8 } },
    3: { 9: "conflict" },
  });
  assert.equal(counts.get(rows[0].key), "conflict");
  assert.equal(counts.get(rows[1].key), "conflict");
  assert.equal(counts.get(rows[2].key), "conflict");
  assert.equal(counts.get(rows[3].key), undefined);
  assert.deepEqual(matrixFactoryTotal(rows, counts), { quantity: 0, matched: 0, partial: true });
});
