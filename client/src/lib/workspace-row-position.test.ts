import { afterEach, expect, it, vi } from "vitest";
import { captureWorkspaceScroll, restoreWorkspaceScroll, followRestoredRows } from "./workspace-scroll-snapshot";

/** A single client rect, typed as the DOMRectList getClientRects returns. */
function oneClientRect(): DOMRectList {
  const rects = [new DOMRect()];
  return Object.assign(rects, { item: (index: number) => rects[index] ?? null });
}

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
  vi.spyOn(row, "getClientRects").mockReturnValue(oneClientRect());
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

it.each([281, -281])("restores independent horizontal regions at %i after remount", (left) => {
  const main = document.createElement("main");
  function mount() {
    const strip = document.createElement("div");
    strip.dataset.horizontalScrollRegion = "true";
    strip.setAttribute("aria-label", "Periods");
    strip.dir = left < 0 ? "rtl" : "ltr";
    Object.defineProperties(strip, { clientHeight: { value: 32 }, clientWidth: { value: 390 } });
    vi.spyOn(strip, "getClientRects").mockReturnValue(oneClientRect());
    main.replaceChildren(strip);
    return strip;
  }
  mount().scrollLeft = left;
  const saved = captureWorkspaceScroll(main);
  const replacement = mount();
  expect(restoreWorkspaceScroll(main, saved)).toBe(true);
  expect(replacement.scrollLeft).toBe(left);
});

it("reacquires a replaced row by key after a refresh without following a different record", async () => {
  const main = document.createElement("main");
  document.body.append(main);
  main.scrollTop = 300;
  main.scrollLeft = 73;
  vi.spyOn(main, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 50, 390, 200));

  function row(id: string, top: number) {
    const node = document.createElement("div");
    node.dataset.rowId = id;
    Object.defineProperties(node, { clientHeight: { value: 30 }, clientWidth: { value: 150 } });
    vi.spyOn(node, "getClientRects").mockReturnValue(oneClientRect());
    vi.spyOn(node, "getBoundingClientRect").mockImplementation(
      () => new DOMRect(0, 50 + top - main.scrollTop, 150, 30)
    );
    return node;
  }

  main.append(row("42", 292));
  const saved = captureWorkspaceScroll(main);
  expect(saved[0].anchor).toEqual({ key: "42", offset: -8 });
  main.scrollTop = 320;
  expect(followRestoredRows(main, saved)).toBeUndefined();
  expect(main.scrollTop).toBe(320);
  main.scrollTop = 300;
  const stop = followRestoredRows(main, saved);
  try {
    main.replaceChildren(row("41", 322));
    await Promise.resolve();
    expect(main.scrollTop).toBe(300);

    const replacement = row("42", 352);
    main.append(replacement);
    await Promise.resolve();
    expect(main.scrollTop).toBe(360);
    expect(replacement.getBoundingClientRect().top - main.getBoundingClientRect().top).toBe(-8);
    expect(main.scrollLeft).toBe(73);
  } finally {
    stop?.();
  }
});
