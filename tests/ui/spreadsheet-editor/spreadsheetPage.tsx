/** Opens the Spreadsheets page with the real Fortune Sheet grid, on workbooks as /api/spreadsheets stores them. */
import type { Sheet } from "@fortune-sheet/core";
import { fireEvent, screen } from "@testing-library/react";
import { vi } from "vitest";
import SpreadsheetEditor from "@/pages/spreadsheet-editor/SpreadsheetEditor";
import { renderPage, type RenderPageOptions } from "../pageHarness";

export const SHEET = "/api/spreadsheets/:id";

/** jsdom has no canvas and no innerText; the grid needs drawing calls to succeed and text to have a width. */
export function stubGridBrowser() {
  Object.defineProperty(HTMLElement.prototype, "innerText", {
    configurable: true,
    get(this: HTMLElement) {
      return this.textContent ?? "";
    },
    set(this: HTMLElement, value: string) {
      this.textContent = value;
    },
  });
  const context = new Proxy<Record<string, unknown>>(
    {},
    {
      get: (target, key) =>
        key in target
          ? target[String(key)]
          : () => ({ width: 10, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 }),
      set: (target, key, value) => {
        target[String(key)] = value;
        return true;
      },
    }
  );
  Object.defineProperty(HTMLCanvasElement.prototype, "getContext", { configurable: true, value: () => context });
}

/** Two numbers in A1:A2 with the cursor on `selected` (default A3). */
export function stockSheet(selected = { row: [2, 2], column: [0, 0] }): Sheet {
  return {
    id: "s1",
    name: "Stock",
    status: 1,
    order: 0,
    row: 12,
    column: 6,
    celldata: [
      { r: 0, c: 0, v: { v: 10, m: "10" } },
      { r: 1, c: 0, v: { v: 5, m: "5" } },
      { r: 0, c: 1, v: { v: "note", m: "note" } },
    ],
    luckysheet_select_save: [selected],
  };
}

export function storedSheet(data: unknown, fields: { id?: number; name?: string } = {}) {
  return {
    id: 4,
    companyId: 1,
    name: "July stock",
    createdBy: "amina",
    createdAt: "2026-06-01T08:00:00.000Z",
    updatedAt: "2026-06-15T08:00:00.000Z",
    ...fields,
    data,
  };
}

export function renderSpreadsheets(stored: Array<ReturnType<typeof storedSheet>>, options: RenderPageOptions = {}) {
  return renderPage(<SpreadsheetEditor />, {
    ...options,
    api: (api) => {
      api.get("/api/spreadsheets", () => stored.map(({ data: _data, ...row }) => row));
      api.get(SHEET, ({ params }) => stored.find((row) => String(row.id) === params.id) ?? {});
      api.patch(SHEET, ({ params, body }) => ({ ...storedSheet([], { id: Number(params.id) }), ...(body as object) }));
      options.api?.(api);
    },
  });
}

/** The grid is ready once its formula box shows. */
export async function openSheet(page: ReturnType<typeof renderSpreadsheets>, name = "July stock") {
  await page.user.click(await screen.findByText(name));
  await screen.findByTestId("button-download-xlsx");
  await vi.waitFor(() => {
    if (!document.querySelector(".fortune-container")) throw new Error("grid not ready");
  });
}

export async function leaveSheet(page: ReturnType<typeof renderSpreadsheets>) {
  await page.user.click(screen.getByRole("button", { name: "Back" }));
  await screen.findByRole("heading", { name: "Spreadsheets" });
}

/** Presses keys inside the grid, as Excel users do (Alt+H, D, R ...). */
export function pressInGrid(...keys: Array<{ key: string; altKey?: boolean }>) {
  const grid = document.querySelector(".fortune-container");
  if (!grid) throw new Error("the grid is not open");
  for (const key of keys) fireEvent.keyDown(grid, key);
}

/** Cell values by address of the sheets in a PATCH body, whichever way they were stored. */
export function cellValues(sheet: Sheet): Record<string, unknown> {
  const cells: Record<string, unknown> = {};
  sheet.data?.forEach((row, r) =>
    row.forEach((cell, c) => {
      if (cell?.v !== undefined || cell?.f) cells[`${r},${c}`] = cell.f ?? cell.v;
    })
  );
  return cells;
}
