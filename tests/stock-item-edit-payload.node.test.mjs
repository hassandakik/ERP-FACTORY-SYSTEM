import assert from "node:assert/strict";
import test from "node:test";
import { stockItemEditPayload } from "../client/src/lib/stockItemEditPayload.ts";

test("metadata edits omit unchanged price, status and classification while preserving explicit changes", () => {
  const original = { name: "Original", sellingPrice: "12.34", active: true, stockGroupId: 4, barcode: undefined };
  assert.deepEqual(stockItemEditPayload(original, { ...original, name: "Renamed", barcode: null }), {
    name: "Renamed",
  });
  assert.deepEqual(stockItemEditPayload(original, { sellingPrice: "0", active: false, stockGroupId: null }), {
    sellingPrice: "0",
    active: false,
    stockGroupId: null,
  });
});
