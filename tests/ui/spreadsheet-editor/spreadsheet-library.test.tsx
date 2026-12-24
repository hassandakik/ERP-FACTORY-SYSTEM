/** Spreadsheets list: create, upload, rename, download and delete. */
import ExcelJS from "exceljs";
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SpreadsheetListItem } from "@/pages/spreadsheet-editor/spreadsheetEditorModel";
import { captureDownloads } from "../excelDownloads";
import { respond } from "../pageHarness";
import {
  cellValues,
  leaveSheet,
  openSheet,
  renderSpreadsheets,
  SHEET,
  stockSheet,
  storedSheet,
  stubGridBrowser,
} from "./spreadsheetPage";

const downloads = captureDownloads();

beforeEach(stubGridBrowser);
afterEach(() => vi.restoreAllMocks());

async function workbookBytes(fill: (sheet: ExcelJS.Worksheet) => void) {
  const workbook = new ExcelJS.Workbook();
  fill(workbook.addWorksheet("Prices"));
  return new Uint8Array(await workbook.xlsx.writeBuffer());
}

/** What POST /api/spreadsheets answers: the stored row. */
const created = ({ body }: { body: unknown }) => {
  const { name, data } = body as { name: string; data: unknown };
  return respond(201, storedSheet(data, { id: 8, name }));
};

describe("spreadsheet list", () => {
  it("shows who made each sheet and when it last changed", async () => {
    const row = (id: number, minutes: number, createdBy: string | null): SpreadsheetListItem => ({
      id,
      name: `Sheet ${id}`,
      createdBy,
      updatedAt: new Date(Date.now() - minutes * 60_000).toISOString(),
    });
    renderSpreadsheets([], {
      api: (api) => {
        api.get("/api/spreadsheets", [
          row(1, 0, "amina"),
          row(2, 5, null),
          row(3, 180, null),
          row(4, 60 * 24 * 3, null),
        ]);
      },
    });
    expect(await screen.findByTestId("card-spreadsheet-1")).toHaveTextContent("Sheet 1Just nowamina");
    expect(screen.getByTestId("card-spreadsheet-2")).toHaveTextContent("5m ago");
    expect(screen.getByTestId("card-spreadsheet-3")).toHaveTextContent("3h ago");
    expect(screen.getByTestId("card-spreadsheet-4")).toHaveTextContent("Jun 12");
  });

  it("offers a retry when the list cannot be read", async () => {
    let broken = true;
    const page = renderSpreadsheets([], {
      api: (api) => {
        api.get("/api/spreadsheets", () => (broken ? respond(500, { message: "boom" }) : []));
      },
    });
    const retry = await screen.findByRole("button", { name: "Try again" });
    broken = false;
    await page.user.click(retry);
    expect(await screen.findByText("No spreadsheets yet")).toBeInTheDocument();
  });

  it("creates a blank sheet and opens it", async () => {
    const page = renderSpreadsheets([], {
      api: (api) => {
        api.post("/api/spreadsheets", created);
      },
    });
    await screen.findByText("No spreadsheets yet");
    await page.user.click(screen.getAllByRole("button", { name: "New Spreadsheet" })[1]);
    expect(await screen.findByRole("button", { name: "Untitled Spreadsheet" })).toBeInTheDocument();
    expect(page.sent("POST", "/api/spreadsheets")).toEqual([
      {
        name: "Untitled Spreadsheet",
        data: [{ id: "1", name: "Sheet1", status: 1, order: 0, celldata: [], row: 50, column: 26 }],
      },
    ]);
    await leaveSheet(page);
  });

  it("stays on the list when the sheet cannot be created", async () => {
    const page = renderSpreadsheets([], {
      api: (api) => {
        api.post("/api/spreadsheets", respond(500, { message: "boom" }));
      },
    });
    await page.user.click((await screen.findAllByRole("button", { name: "New Spreadsheet" }))[0]);
    expect(await screen.findByText("Error creating spreadsheet")).toBeInTheDocument();
    expect(screen.getByText("No spreadsheets yet")).toBeInTheDocument();
  });

  it("deletes a sheet only after confirmation, and says when it could not", async () => {
    let refuse = true;
    const stored = [storedSheet([stockSheet()])];
    const page = renderSpreadsheets(stored, {
      api: (api) => {
        api.delete(SHEET, () => {
          if (refuse) return respond(500, { message: "boom" });
          stored.length = 0;
          return { message: "Spreadsheet deleted" };
        });
      },
    });
    const ask = async () => {
      await page.user.click(await screen.findByRole("button", { name: "Delete" }));
      return screen.findByRole("alertdialog", { name: "Delete spreadsheet?" });
    };
    await page.user.click(within(await ask()).getByRole("button", { name: "Cancel" }));
    expect(page.writes()).toEqual([]);
    // Asking to delete must not open the sheet.
    expect(screen.getByRole("heading", { name: "Spreadsheets" })).toBeInTheDocument();

    await page.user.click(within(await ask()).getByRole("button", { name: "Delete" }));
    expect(await screen.findByText("Error deleting spreadsheet")).toBeInTheDocument();
    expect(screen.getByText("July stock")).toBeInTheDocument();
    refuse = false;
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    await page.user.click(within(await ask()).getByRole("button", { name: "Delete" }));
    expect(await screen.findByText("No spreadsheets yet")).toBeInTheDocument();
  });
});

describe("uploading a workbook", () => {
  it("stores the cells together with the original file, and downloads edits into that file", async () => {
    const bytes = await workbookBytes((sheet) => {
      sheet.getCell("A1").value = "Shirts";
      sheet.getCell("B1").value = 12.5;
    });
    const page = renderSpreadsheets([], {
      api: (api) => {
        api.post("/api/spreadsheets", created);
      },
    });
    await page.user.upload(screen.getByTestId("input-upload-xlsx"), new File([bytes], "Prices July.xlsx"));
    expect(await screen.findByRole("button", { name: "Prices July" }, { timeout: 10_000 })).toBeInTheDocument();
    const [body] = page.sent("POST", "/api/spreadsheets");
    expect(body).toMatchObject({
      name: "Prices July",
      data: { mode: "excel", rawXlsx: Buffer.from(bytes).toString("base64") },
    });

    await page.user.click(screen.getByTestId("button-download-xlsx"));
    const { name, workbook } = await downloads.workbook();
    expect(name).toBe("Prices July.xlsx");
    expect(workbook.getWorksheet("Prices")?.getCell("B1").value).toBe(12.5);
    await leaveSheet(page);
  });

  it("explains a file it cannot read and creates nothing", async () => {
    const page = renderSpreadsheets([]);
    await page.user.upload(screen.getByTestId("input-upload-xlsx"), new File(["not a zip"], "broken.xlsx"));
    expect(await screen.findByText("Could not read file")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("says so when the original file is too damaged to export", async () => {
    const data = { mode: "excel", rawXlsx: "bm90IGEgemlw", sheets: [stockSheet()] };
    const page = renderSpreadsheets([storedSheet(data)]);
    await openSheet(page);
    await page.user.click(screen.getByTestId("button-download-xlsx"));
    expect(await screen.findByText("Export failed")).toBeInTheDocument();
    expect(downloads.files).toEqual([]);
    await leaveSheet(page);
  });
});

describe("an open sheet", () => {
  it("offers a retry when it cannot be loaded", async () => {
    let broken = true;
    const page = renderSpreadsheets([storedSheet([stockSheet()])], {
      api: (api) => {
        api.get(SHEET, () => (broken ? respond(500, { message: "boom" }) : storedSheet([stockSheet()])));
      },
    });
    await page.user.click(await screen.findByText("July stock"));
    const retry = await screen.findByRole("button", { name: "Try again" });
    broken = false;
    await page.user.click(retry);
    await waitFor(() => expect(document.querySelector(".fortune-container")).toBeInTheDocument());
    await leaveSheet(page);
  });

  it("is renamed with Enter, and keeps its name on Escape or an empty one", async () => {
    const page = renderSpreadsheets([storedSheet([stockSheet()])]);
    await openSheet(page);
    const rename = async (name: string) => {
      await page.user.click(screen.getByTestId("button-rename-spreadsheet"));
      const input = screen.getByRole("textbox", { name: "Name" });
      await page.user.clear(input);
      await page.user.type(input, name);
    };
    await rename("Wrong{Escape}");
    expect(screen.getByRole("button", { name: "July stock" })).toBeInTheDocument();
    await rename("   {Enter}");
    expect(screen.getByRole("button", { name: "July stock" })).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
    await rename(" August stock {Enter}");
    expect(await screen.findByRole("button", { name: "August stock" })).toBeInTheDocument();
    expect(page.sent("PATCH", SHEET)).toEqual([{ name: "August stock" }]);
    await leaveSheet(page);
  });

  it("downloads a sheet made here with its values", async () => {
    const page = renderSpreadsheets([storedSheet([stockSheet()])]);
    await openSheet(page);
    await page.user.click(screen.getByTestId("button-download-xlsx"));
    const { name, workbook } = await downloads.workbook();
    expect(name).toBe("July stock.xlsx");
    expect(workbook.getWorksheet("Stock")?.getCell("A1").value).toBe(10);
    await leaveSheet(page);
  });

  it("says so when a sheet made here cannot be written, such as a tab name Excel forbids", async () => {
    const page = renderSpreadsheets([storedSheet([{ ...stockSheet(), name: "In/Out" }])]);
    await openSheet(page);
    await page.user.click(screen.getByTestId("button-download-xlsx"));
    expect(await screen.findByText("Export failed")).toBeInTheDocument();
    expect(downloads.files).toEqual([]);
    await leaveSheet(page);
  });

  it("opens a sheet saved by the grid in its dense form", async () => {
    const { celldata: _cells, ...rest } = stockSheet();
    const dense = {
      ...rest,
      data: [
        [{ v: 7, m: "7" }, null],
        [null, { v: "kept", m: "kept" }],
      ],
    };
    const page = renderSpreadsheets([storedSheet([dense])]);
    await openSheet(page);
    expect(cellValues(dense)).toEqual({ "0,0": 7, "1,1": "kept" });
    await page.user.click(screen.getByTestId("button-download-xlsx"));
    const { workbook } = await downloads.workbook();
    expect(workbook.getWorksheet("Stock")?.getCell("B2").value).toBe("kept");
    await leaveSheet(page);
  });
});
