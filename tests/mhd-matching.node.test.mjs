import { test } from "node:test";
import assert from "node:assert/strict";
import { matchMhdItems } from "../server/services/reports/mhdItemMatching.ts";
const item = (companyId, id, code, ...aliases) => ({ companyId, id, code, aliases });
test("matches main, reverse and shared aliases, preserving punctuation, prefixes and zeroes", () => {
  const result = matchMhdItems(
    1,
    [2, 3, 4, 5],
    [
      item(1, 1, "EG-A01", "GS01", "AB01"),
      item(2, 2, " eg-a01 "),
      item(3, 3, "gs01"),
      item(4, 4, "K", "EG-A01"),
      item(5, 5, "M", "AB01"),
      item(2, 6, "A01"),
      item(2, 7, "EG-A1"),
      item(2, 8, "EGA01"),
      item(6, 9, "GS01"),
    ]
  );
  assert.deepEqual(result.items, { 1: { 2: 2, 3: 3, 4: 4, 5: 5 } });
});
test("refuses competing direct and alias identities, including reverse collisions", () => {
  const data = [item(1, 1, "A"), item(1, 2, "B"), item(2, 3, "A", "B"), item(3, 4, "A"), item(3, 5, "X", "A")];
  assert.deepEqual(matchMhdItems(1, [1, 2, 3], data).items, {
    1: { 1: 1, 2: "conflict", 3: "conflict" },
    2: { 1: 2, 2: "conflict" },
  });
});
test("never bridges through a third company or blank aliases", () => {
  assert.deepEqual(matchMhdItems(1, [2, 3], [item(1, 1, "A", " "), item(2, 2, "B", "A"), item(3, 3, "B", "")]).items, {
    1: { 2: 2 },
  });
});
