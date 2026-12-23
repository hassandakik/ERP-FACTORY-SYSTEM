import assert from "node:assert/strict";
import test from "node:test";
import { headerOffset, tableViewport } from "../client/src/components/ui/workspace-table-scroll.ts";

test("headers follow main only until the last row leaves", () => {
  assert.equal(headerOffset(20, 500, 40), 0);
  assert.equal(headerOffset(-150, 500, 40), 150);
  assert.equal(headerOffset(-510, 500, 40), 460);
  assert.equal(headerOffset(-10, 0, 40), 0);
});

test("page-owned tables measure the visible window, not the whole list", (t) => {
  const main = { clientTop: 1, clientHeight: 640, getBoundingClientRect: () => ({ top: 55 }) };
  let top = 240;
  const table = {
    closest: () => main,
    getBoundingClientRect: () => ({ top }),
    clientHeight: 52000,
    scrollTop: 0,
  };
  const previous = globalThis.getComputedStyle;
  t.after(() => {
    if (previous) globalThis.getComputedStyle = previous;
    else delete globalThis.getComputedStyle;
  });
  globalThis.getComputedStyle = () => ({ getPropertyValue: () => "1" });
  assert.deepEqual(tableViewport(table), { start: 0, height: 640 });
  top = 56 - 51360;
  assert.deepEqual(tableViewport(table), { start: 51360, height: 640 });
  globalThis.getComputedStyle = () => ({ getPropertyValue: () => "" });
  assert.deepEqual(tableViewport({ ...table, scrollTop: 420, clientHeight: 300 }), { start: 420, height: 300 });
});

test("standalone dialogs still use their own scroll position", () => {
  const dialog = { closest: () => null, scrollTop: 104, clientHeight: 360 };
  assert.deepEqual(tableViewport(dialog), { start: 104, height: 360 });
});
