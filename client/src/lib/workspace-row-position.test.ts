import { afterEach, expect, it, vi } from "vitest";
import { followRestoredRows } from "./workspace-scroll-snapshot";

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

it("anchors the returned row until the first user input and never resets horizontal scroll", async () => {
  const main = document.createElement("main");
  main.id = "main-content";
  const row = document.createElement("div");
  row.dataset.rowId = "42";
  main.append(row);
  document.body.append(main);
  main.scrollTop = 300;
  main.scrollLeft = 73;
  Object.defineProperties(row, { clientHeight: { value: 30 }, clientWidth: { value: 150 } });
  vi.spyOn(row, "getClientRects").mockReturnValue([new DOMRect()] as unknown as DOMRectList);
  vi.spyOn(row, "getBoundingClientRect").mockImplementation(
    () => new DOMRect(0, 312 + main.childElementCount * 30 - main.scrollTop, 150, 30)
  );
  const stop = followRestoredRows(main, [{ key: "main", top: 300, left: 73, anchor: { key: "42", offset: 42 } }]);
  try {
    main.prepend(document.createElement("div"));
    await Promise.resolve();
    expect(main.scrollTop).toBe(330);
    expect(main.scrollLeft).toBe(73);
    window.dispatchEvent(new Event("wheel"));
    main.prepend(document.createElement("div"));
    await Promise.resolve();
    expect(main.scrollTop).toBe(330);
  } finally {
    stop?.();
  }
});
