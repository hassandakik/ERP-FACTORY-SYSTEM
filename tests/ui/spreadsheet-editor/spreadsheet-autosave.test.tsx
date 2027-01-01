/**
 * Spreadsheets: editing a sheet in the grid, autosave, and leaving with unsaved edits.
 * Each test ends back on the list: the closing accessibility scan would otherwise
 * judge Fortune Sheet's own toolbar, which is not ours to fix.
 */
import type { Sheet } from "@fortune-sheet/core";
import { screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { respond } from "../pageHarness";
import {
  cellValues,
  leaveSheet,
  openSheet,
  pressInGrid,
  renderSpreadsheets,
  SHEET,
  stockSheet,
  storedSheet,
  stubGridBrowser,
} from "./spreadsheetPage";

beforeEach(stubGridBrowser);
afterEach(() => {
  vi.restoreAllMocks();
});

const autoSum = () => pressInGrid({ key: "=", altKey: true });
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
type SavedBody = { data: Sheet[] };
const savedCells = (body: unknown) => cellValues((body as SavedBody).data[0]);

describe("autosave", () => {
  it("does not write the sheet back just because it was opened", async () => {
    const page = renderSpreadsheets([storedSheet([stockSheet()])]);
    await openSheet(page);
    await pause(1700);
    expect(page.writes()).toEqual([]);
    expect(screen.getByText("Saved")).toBeInTheDocument();
    await leaveSheet(page);
    expect(page.writes()).toEqual([]);
  });

  it("saves an edit once and then rests", async () => {
    const page = renderSpreadsheets([storedSheet([stockSheet()])]);
    await openSheet(page);
    autoSum();
    expect(await screen.findByText("Unsaved changes")).toBeInTheDocument();
    expect(await screen.findByText("Saved")).toBeInTheDocument();
    await pause(3500);
    expect(page.api.callsTo("PATCH", SHEET)).toHaveLength(1);
    expect(page.api.callsTo("PATCH", SHEET)[0].params).toEqual({ id: "4" });
    expect(savedCells(page.sent("PATCH", SHEET)[0])).toEqual({
      "0,0": 10,
      "0,1": "note",
      "1,0": 5,
      "2,0": "=SUM(A1:A2)",
    });
    await leaveSheet(page);
    expect(page.api.callsTo("PATCH", SHEET)).toHaveLength(1);
  });

  it("says when a save failed and tries again on leaving", async () => {
    let refuse = true;
    const page = renderSpreadsheets([storedSheet([stockSheet()])], {
      api: (api) => {
        api.patch(SHEET, () => (refuse ? respond(500, { message: "disk full" }) : storedSheet([])));
      },
    });
    await openSheet(page);
    autoSum();
    expect(await screen.findByText("Could not save.")).toBeInTheDocument();
    expect(screen.getByText("Unsaved changes")).toBeInTheDocument();
    refuse = false;
    await leaveSheet(page);
    await waitFor(() => expect(page.sent("PATCH", SHEET)).toHaveLength(2));
    expect(savedCells(page.sent("PATCH", SHEET)[1])).toMatchObject({ "2,0": "=SUM(A1:A2)" });
  });
});

describe("leaving a sheet", () => {
  it("saves edits that autosave had not reached, and shows them when reopened", async () => {
    const page = renderSpreadsheets([storedSheet([stockSheet()])]);
    await openSheet(page);
    autoSum();
    await screen.findByText("Unsaved changes");
    await leaveSheet(page);
    await waitFor(() => expect(page.sent("PATCH", SHEET)).toHaveLength(1));

    // The next edit must build on the first one, not on the copy loaded before it.
    await openSheet(page);
    pressInGrid({ key: "i", altKey: true }, { key: "r" });
    await waitFor(() => expect(page.sent("PATCH", SHEET)).toHaveLength(2));
    expect(savedCells(page.sent("PATCH", SHEET)[1])).toEqual({
      "0,0": 10,
      "0,1": "note",
      "1,0": 5,
      "3,0": "=SUM(A1:A2)",
    });
    await leaveSheet(page);
  });

  it("keeps an uploaded workbook's original file when saving on the way out", async () => {
    const data = { mode: "excel", rawXlsx: "UEsDBA==", sheets: [stockSheet()] };
    const page = renderSpreadsheets([storedSheet(data)]);
    await openSheet(page);
    autoSum();
    await screen.findByText("Unsaved changes");
    await leaveSheet(page);
    await waitFor(() => expect(page.sent("PATCH", SHEET)).toHaveLength(1));
    expect(page.sent("PATCH", SHEET)[0]).toMatchObject({ data: { mode: "excel", rawXlsx: "UEsDBA==" } });
  });

  it("does not lose an edit made while the previous save was still running", async () => {
    let finish: (() => void) | undefined;
    const page = renderSpreadsheets([storedSheet([stockSheet()])], {
      api: (api) => {
        api.patch(SHEET, async () => {
          await new Promise<void>((resolve) => {
            finish = resolve;
          });
          return storedSheet([]);
        });
      },
    });
    await openSheet(page);
    autoSum();
    await screen.findByText("Saving…");
    pressInGrid({ key: "i", altKey: true }, { key: "c" });
    await screen.findByText("Unsaved changes");
    finish?.();
    await pause(100);
    expect(screen.getByText("Unsaved changes")).toBeInTheDocument();
    await leaveSheet(page);
    await waitFor(() => expect(page.sent("PATCH", SHEET)).toHaveLength(2));
    expect(savedCells(page.sent("PATCH", SHEET)[1])).toMatchObject({ "0,1": 10, "0,2": "note" });
    finish?.();
  });
});

describe("keyboard shortcuts", () => {
  async function saved(keys: Parameters<typeof pressInGrid>, selected?: Parameters<typeof stockSheet>[0]) {
    const page = renderSpreadsheets([storedSheet([stockSheet(selected)])]);
    await openSheet(page);
    // Enter only moves on: had the grid also opened the cell for typing, it would now store it empty.
    pressInGrid(...keys, { key: "Enter" });
    await waitFor(() => expect(page.sent("PATCH", SHEET)).toHaveLength(1));
    await leaveSheet(page);
    return savedCells(page.sent("PATCH", SHEET)[0]);
  }
  const top = { row: [0, 0], column: [0, 0] };

  it("deletes the selected row with Alt+H, D, R", async () => {
    expect(await saved([{ key: "h", altKey: true }, { key: "d" }, { key: "r" }], top)).toEqual({ "0,0": 5 });
  });

  it("deletes the selected column with Alt+H, D, C", async () => {
    expect(await saved([{ key: "h", altKey: true }, { key: "d" }, { key: "c" }], top)).toEqual({ "0,0": "note" });
  });

  it("writes an empty sum when nothing is above the cell", async () => {
    expect(await saved([{ key: "=", altKey: true }], { row: [4, 4], column: [2, 2] })).toMatchObject({
      "4,2": "=SUM()",
    });
  });

  it("forgets a half-typed shortcut after another key or a pause", async () => {
    const page = renderSpreadsheets([storedSheet([stockSheet(top)])]);
    await openSheet(page);
    pressInGrid({ key: "h", altKey: true }, { key: "Escape" }, { key: "d" }, { key: "r" });
    pressInGrid({ key: "h", altKey: true }, { key: "Alt" });
    await pause(1600);
    pressInGrid({ key: "d" }, { key: "r" });
    // Loose letters save nothing by themselves, so end with one whole shortcut and count the rows it leaves.
    pressInGrid({ key: "h", altKey: true }, { key: "d" }, { key: "r" });
    await waitFor(() => expect(page.sent("PATCH", SHEET).length).toBeGreaterThan(0), { timeout: 10_000 });
    await leaveSheet(page);
    // Only the top row is gone: the half-typed shortcuts deleted nothing.
    expect(savedCells(page.sent("PATCH", SHEET).at(-1))).toEqual({ "0,0": 5 });
  });
});
