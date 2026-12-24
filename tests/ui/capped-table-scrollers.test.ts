import { expect, it } from "vitest";

import { markCappedTableScrollers } from "@/components/ui/workspace-table-scroll";

it("marks the shared table cap, and other capped scrollers only when they hold a table directly", () => {
  const page = document.createElement("div");
  page.innerHTML = `
    <div id="class-cap" class="overflow-auto max-h-96"><table></table></div>
    <div id="style-cap" class="overflow-y-auto" style="max-height: 300px"><div data-table-scroll-region></div></div>
    <div id="shared-cap" class="max-h-(--workspace-table-max-height)"><div><table></table></div></div>
    <div id="no-cap" class="overflow-auto"><table></table></div>
    <div id="no-table" class="overflow-auto max-h-96"><p></p></div>`;
  const marked = () => Array.from(page.querySelectorAll('[data-capped-table-scroll="true"]'), (node) => node.id);
  markCappedTableScrollers(page);
  expect(marked()).toEqual(["class-cap", "style-cap", "shared-cap"]);

  page.querySelector("#class-cap table")?.remove();
  markCappedTableScrollers(page);
  expect(marked()).toEqual(["style-cap", "shared-cap"]);
});
