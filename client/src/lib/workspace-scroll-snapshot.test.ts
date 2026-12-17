import { defined } from "@shared/defined";
import { afterEach, describe, expect, it, vi } from "vitest";
import { captureWorkspaceScroll, restoreWorkspaceScroll } from "./workspace-scroll-snapshot";

function box(node: HTMLElement, top: number, height: number) {
  Object.defineProperties(node, {
    clientHeight: { configurable: true, value: height },
    clientWidth: { configurable: true, value: 300 },
  });
  const rect = () => ({
    top,
    bottom: top + height,
    left: 0,
    right: 300,
    width: 300,
    height,
    x: 0,
    y: top,
    toJSON: () => ({}),
  });
  vi.spyOn(node, "getBoundingClientRect").mockImplementation(rect);
  const clientRect = rect();
  const clientRects: DOMRectList = {
    length: 1,
    0: clientRect,
    item: (index) => (index === 0 ? clientRect : null),
    [Symbol.iterator]: () => [clientRect][Symbol.iterator](),
  };
  vi.spyOn(node, "getClientRects").mockReturnValue(clientRects);
}

afterEach(() => {
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

describe("workspace scroll snapshots", () => {
  it("captures separate table offsets on both axes and a visible stable row", () => {
    document.body.innerHTML =
      '<main id="main-content"><div data-history-scroll-region="ledger"><div data-history-row="record-17"></div></div></main>';
    const main = defined(document.querySelector("main"), "main element");
    const panel = main.firstElementChild as HTMLElement;
    const row = panel.firstElementChild as HTMLElement;
    box(main, 0, 500);
    box(panel, 100, 200);
    box(row, 124, 30);
    Object.defineProperty(panel, "scrollHeight", { value: 1000 });
    main.scrollTop = 41;
    panel.scrollTop = 350;
    panel.scrollLeft = 90;

    const saved = captureWorkspaceScroll(main);
    expect(saved).toContainEqual({ key: "ledger:0", top: 350, left: 90, anchor: { key: "record-17", offset: 24 } });
    expect(saved[0]).toMatchObject({ key: "main", top: 41 });
  });

  it("uses saved pixels to materialize a missing virtual row", () => {
    document.body.innerHTML = '<main id="main-content"><div data-history-scroll-region="ledger"></div></main>';
    const main = defined(document.querySelector("main"), "main element");
    const panel = main.firstElementChild as HTMLElement;
    box(main, 0, 500);
    box(panel, 100, 200);
    const saved = [{ key: "ledger:0", top: 4500, left: 60, anchor: { key: "record-80", offset: 12 } }];
    expect(restoreWorkspaceScroll(main, saved)).toBe(false);
    expect(panel.scrollTop).toBe(4500);
    expect(panel.scrollLeft).toBe(60);
    const row = document.createElement("div");
    row.dataset.historyRow = "record-80";
    panel.appendChild(row);
    box(row, 112, 30);
    expect(restoreWorkspaceScroll(main, saved)).toBe(true);
  });

  it("restores independent report strips and ledger-table offsets after the visit is rebuilt in LTR and RTL", () => {
    document.body.innerHTML = `
      <main id="main-content">
        <div data-horizontal-scroll-region="true" aria-label="Report periods"></div>
        <div data-horizontal-scroll-region="true" aria-label="Report columns"></div>
        <div data-table-scroll-region="ledger" data-testid="ledger-table"></div>
      </main>`;
    const main = defined(document.querySelector("main"), "main element");
    const [periods, columns, table] = Array.from(main.children) as HTMLElement[];
    box(main, 0, 500);
    box(periods, 10, 32);
    box(columns, 52, 32);
    box(table, 100, 300);
    Object.defineProperty(table, "scrollHeight", { configurable: true, value: 1800 });

    periods.dir = "ltr";
    columns.dir = "rtl";
    periods.scrollLeft = 281;
    columns.scrollLeft = -97;
    table.scrollLeft = 64;
    table.scrollTop = 840;

    const saved = captureWorkspaceScroll(main);
    expect(saved).toContainEqual({ key: "Report periods:0", top: 0, left: 281 });
    expect(saved).toContainEqual({ key: "Report columns:0", top: 0, left: -97 });
    expect(saved).toContainEqual({ key: "ledger-table:0", top: 840, left: 64 });

    document.body.innerHTML = `
      <main id="main-content">
        <div data-horizontal-scroll-region="true" aria-label="Report periods"></div>
        <div data-horizontal-scroll-region="true" aria-label="Report columns"></div>
        <div data-table-scroll-region="ledger" data-testid="ledger-table"></div>
      </main>`;
    const rebuiltMain = defined(document.querySelector("main"), "rebuilt main element");
    const [rebuiltPeriods, rebuiltColumns, rebuiltTable] = Array.from(rebuiltMain.children) as HTMLElement[];
    box(rebuiltMain, 0, 500);
    box(rebuiltPeriods, 10, 32);
    box(rebuiltColumns, 52, 32);
    box(rebuiltTable, 100, 300);
    Object.defineProperty(rebuiltTable, "scrollHeight", { configurable: true, value: 1800 });

    expect(restoreWorkspaceScroll(rebuiltMain, saved)).toBe(true);
    expect(rebuiltPeriods.scrollLeft).toBe(281);
    expect(rebuiltColumns.scrollLeft).toBe(-97);
    expect([rebuiltTable.scrollTop, rebuiltTable.scrollLeft]).toEqual([840, 64]);
  });

  it("waits when the saved panel has not mounted", () => {
    const main = document.createElement("main");
    expect(restoreWorkspaceScroll(main, [{ key: "late:0", top: 20, left: 5 }])).toBe(false);
  });

  it("corrects for a row moving after data refresh", () => {
    document.body.innerHTML =
      '<main id="main-content"><div data-history-scroll-region="ledger"><div data-history-row="record-17"></div></div></main>';
    const main = defined(document.querySelector("main"), "main element");
    const panel = main.firstElementChild as HTMLElement;
    const row = panel.firstElementChild as HTMLElement;
    box(main, 0, 500);
    box(panel, 100, 200);
    box(row, 150, 30);
    panel.scrollTop = 350;
    expect(
      restoreWorkspaceScroll(main, [{ key: "ledger:0", top: 350, left: 0, anchor: { key: "record-17", offset: 24 } }])
    ).toBe(false);
    expect(panel.scrollTop).toBe(376);
  });
});
