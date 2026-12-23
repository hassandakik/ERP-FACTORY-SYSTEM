// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { TABLE_FRAME_ATTRIBUTE, markTableFrames } from "./workspace-table-scroll";

function page(html: string) {
  const root = document.createElement("div");
  root.innerHTML = html;
  return root;
}

describe("markTableFrames", () => {
  it("marks a capped overflow wrapper written directly around a table or scroll region", () => {
    const root = page(`
      <div id="class-cap" class="overflow-auto max-h-[60vh]"><table></table></div>
      <div id="inline-cap" class="overflow-y-auto" style="max-height: 400px"><div data-table-scroll-region></div></div>
    `);
    markTableFrames(root);
    expect(root.querySelector("#class-cap")?.getAttribute(TABLE_FRAME_ATTRIBUTE)).toBe("true");
    expect(root.querySelector("#inline-cap")?.getAttribute(TABLE_FRAME_ATTRIBUTE)).toBe("true");
  });

  it("marks anything capped at the shared workspace table height", () => {
    const root = page(
      `<div id="workspace-cap" class="max-h-(--workspace-table-max-height) overflow-auto"><ul></ul></div>`
    );
    markTableFrames(root);
    expect(root.querySelector("#workspace-cap")?.getAttribute(TABLE_FRAME_ATTRIBUTE)).toBe("true");
  });

  it("leaves uncapped wrappers, non-scrolling caps and indirect tables alone", () => {
    const root = page(`
      <div id="uncapped" class="overflow-auto"><table></table></div>
      <div id="not-scrolling" class="max-h-96"><table></table></div>
      <div id="indirect" class="overflow-auto max-h-96"><section><table></table></section></div>
      <div id="no-table" class="overflow-auto max-h-96"><ul></ul></div>
    `);
    markTableFrames(root);
    expect(root.querySelectorAll(`[${TABLE_FRAME_ATTRIBUTE}]`)).toHaveLength(0);
  });
});
