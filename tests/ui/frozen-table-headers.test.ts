import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { bindFrozenHeaders } from "@/components/ui/frozen-table-headers";

let cleanup = (): void => undefined;
let tableTop = 0;

const box = (top: number, height: number) => ({ top, bottom: top + height, height, left: 0, right: 500 }) as DOMRect;
const frame = () => new Promise((resolve) => setTimeout(resolve, 40));
const inset = (selector: string) =>
  document.querySelector<HTMLElement>(`${selector} thead`)?.style.getPropertyValue("--frozen-header-offset");

beforeEach(() => {
  // jsdom has no layout: the scroller starts at 100, and its tables move with `tableTop`.
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    if (this.matches(".ui-tabs")) return box(100, 40);
    return this.matches("#scroller") ? box(100, 600) : box(tableTop, 2000);
  });
  vi.spyOn(Element.prototype, "getClientRects").mockReturnValue(Object.assign([box(0, 1)], { item: () => box(0, 1) }));
  vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(3000);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(600);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

const table = "<table><thead><tr><th>Name</th></tr></thead><tbody></tbody></table>";
function open(content: string) {
  document.body.innerHTML = `<div id="scroller" style="overflow-y: auto">${content}</div>`;
  cleanup = bindFrozenHeaders(document.body);
  return document.getElementById("scroller") as HTMLElement;
}

it("follows the page past a sideways scroller that would otherwise trap the header", async () => {
  tableTop = 300;
  const scroller = open(`<div id="wide" style="overflow-x: auto">${table}</div>`);
  await frame();
  expect(inset("#wide")).toBe("-200px");
  tableTop = -400;
  scroller.dispatchEvent(new Event("scroll"));
  await frame();
  expect(inset("#wide")).toBe("500px");
});

it("covers tables added later, such as a list that finished loading", async () => {
  tableTop = -50;
  const scroller = open("");
  scroller.innerHTML = `<div id="late" style="overflow-x: auto">${table}</div>`;
  await frame();
  expect(inset("#late")).toBe("150px");
});

it("stops underneath page tabs that are pinned at the top", async () => {
  tableTop = -50;
  const tabs = (position: string) => `<div class="ui-tabs" data-sticky="true" style="position: ${position}"></div>`;
  open(`${tabs("sticky")}<div id="wide" style="overflow-x: auto">${table}</div>`);
  await frame();
  expect(inset("#wide")).toBe("190px");
  cleanup();
  open(`${tabs("static")}<div id="wide" style="overflow-x: auto">${table}</div>`);
  await frame();
  expect(inset("#wide")).toBe("150px");
});

it("stops following tables that have closed, and follows each open one once", async () => {
  const observe = vi.fn();
  const unobserve = vi.fn();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe = observe;
      unobserve = unobserve;
      disconnect = vi.fn();
    }
  );
  const scroller = open(`<div id="dialog">${table}</div>`);
  const closed = scroller.querySelector("table");
  await frame();
  scroller.insertAdjacentHTML("beforeend", table);
  await frame();
  expect(observe).toHaveBeenCalledTimes(2);
  expect(unobserve).not.toHaveBeenCalled();
  document.getElementById("dialog")?.remove();
  await frame();
  expect(unobserve.mock.calls).toEqual([[closed]]);
});

it("leaves phone cards and report pictures alone", async () => {
  tableTop = -50;
  open(
    `<div id="cards" style="overflow-x: auto">${table.replace("<table", '<table data-mobile-cards="true"')}</div>
     <div id="picture" aria-hidden="true" style="overflow-x: auto">${table}</div>`
  );
  await frame();
  expect(inset("#cards")).toBe("");
  expect(inset("#picture")).toBe("");
});
