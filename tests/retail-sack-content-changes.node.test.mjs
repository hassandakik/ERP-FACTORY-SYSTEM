import test from "node:test";
import assert from "node:assert/strict";
import { applySackContentChange as change } from "../server/services/retail/change-sack-contents/retailSackContentChanges.mjs";
test("append, remove and edit never recycle line identities", () => {
  const a = change([], 2, {
    kind: "append",
    lines: [
      { name: "A", quantity: 150 },
      { name: "B", quantity: 50 },
    ],
  });
  const b = change(a.rows, a.nextRow, { kind: "remove", rowNumber: 2 });
  const c = change(b.rows, b.nextRow, { kind: "append", lines: [{ name: "C", quantity: 1 }] });
  const d = change(c.rows, c.nextRow, { kind: "edit", rowNumber: 3, line: { name: "B", quantity: 200 } });
  assert.deepEqual(
    a.rows.map((r) => r.rowNumber),
    [2, 3]
  );
  assert.deepEqual(
    c.rows.map((r) => r.rowNumber),
    [3, 4]
  );
  assert.equal(d.rows[0].quantity, 200);
  assert.equal(d.rows[0].rowNumber, 3);
  assert.equal(a.rows[0].quantity, 150);
  assert.throws(() => change(a.rows, 3, { kind: "remove", rowNumber: 2 }));
  assert.throws(() => change(c.rows, c.nextRow, { kind: "edit", rowNumber: 2, line: {} }));
  assert.throws(() => change([], 2, { kind: "append", lines: [] }));
});
test("several 5000-row imports can accumulate in a single sack", () => {
  const rows = Array.from({ length: 5000 }, (_, i) => ({ name: String(i), quantity: 1 }));
  const a = change([], 2, { kind: "append", lines: rows });
  const b = change(a.rows, a.nextRow, { kind: "append", lines: rows });
  assert.equal(b.rows.length, 10000);
  assert.equal(b.nextRow, 10002);
  assert.equal(b.rows.at(-1).rowNumber, 10001);
  assert.throws(() => change([], 2, { kind: "append", lines: [...rows, rows[0]] }));
});
