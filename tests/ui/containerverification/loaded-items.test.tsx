/** The list of what was loaded: typing it in, correcting it, and reading it from a workbook. */
import { describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import * as excelHelper from "@/lib/excelHelper";
import { fill } from "../pageControls";
import { respond } from "../pageHarness";
import { loaded, openVerification } from "./verification";

const POPULATE = "/api/containers/5/auto-populate-loaded-items";

async function workbook(rows: Array<Record<string, unknown>>) {
  const book = excelHelper.utils.book_new();
  excelHelper.utils.book_append_sheet(book, excelHelper.utils.json_to_sheet(rows), "Loaded");
  return new File([await book.xlsx.writeBuffer()], "loaded.xlsx");
}
const field = (name: string) => screen.getByRole("textbox", { name });

describe("the loaded items", () => {
  it("reads them from the container's orders once on opening", async () => {
    const page = await openVerification();
    expect(await screen.findByRole("row", { name: /^A1/ })).toHaveTextContent("A1Shirts1045.000100.00");
    await waitFor(() => expect(page.api.callsTo("POST", POPULATE)).toHaveLength(1));
    expect(page.api.callsTo("POST", POPULATE)[0].query.get("replace")).toBe("true");
  });

  it("adds one, keeping what was typed when it is refused", async () => {
    const page = await openVerification((api) =>
      api.post("/api/containers/5/loaded-items", respond(400, { message: "Unknown barcode" }))
    );
    await screen.findByRole("row", { name: /^A1/ });
    await page.user.click(screen.getByRole("button", { name: "Add" }));
    await fill(field("Barcode"), "C3");
    await fill(field("Item"), "Caps");
    await fill(field("Qty"), "4");
    await fill(field("Wt/Bale"), "30.5");
    await fill(field("Price/Bale"), "55.25");
    await page.user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Unknown barcode")).toBeInTheDocument();
    expect(field("Barcode")).toHaveValue("C3");
    page.api.post("/api/containers/5/loaded-items", respond(201, { ...loaded, id: 2 }));
    await page.user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.queryByRole("textbox", { name: "Barcode" })).toBeNull());
    expect(page.sent("POST", "/api/containers/5/loaded-items").at(-1)).toEqual({
      barcode: "C3",
      itemName: "Caps",
      qty: "4",
      weightPerBale: "30.5",
      pricePerBale: "55.25",
    });
    await page.user.click(screen.getByRole("button", { name: "Add" }));
    expect(field("Barcode")).toHaveValue("");
    await page.user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("textbox", { name: "Barcode" })).toBeNull();
  });

  it("corrects and removes one, and says when that is refused", async () => {
    const page = await openVerification((api) => {
      api.patch("/api/container-loaded-items/1", respond(403, { message: "Access denied" }));
      api.delete("/api/container-loaded-items/1", respond(403, { message: "Not yours" }));
    });
    const row = await screen.findByRole("row", { name: /^A1/ });
    await page.user.click(within(row).getByRole("button", { name: "Edit" }));
    await fill(field("Barcode"), "A2");
    await fill(field("Item"), "Tops");
    await fill(field("Qty"), "11");
    await fill(field("Wt/Bale"), "44");
    await fill(field("Price/Bale"), "99");
    await page.user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Access denied")).toBeInTheDocument();
    expect(field("Qty")).toHaveValue("11");
    page.api.patch("/api/container-loaded-items/1", loaded);
    await page.user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.queryByRole("textbox", { name: "Qty" })).toBeNull());
    expect(page.sent("PATCH", "/api/container-loaded-items/1").at(-1)).toEqual({
      barcode: "A2",
      itemName: "Tops",
      qty: "11",
      weightPerBale: "44",
      pricePerBale: "99",
    });
    await page.user.click(screen.getByRole("button", { name: "Edit" }));
    await page.user.click(screen.getByRole("button", { name: "Cancel" }));
    await page.user.click(screen.getByRole("button", { name: "Delete" }));
    expect(await screen.findByText("Not yours")).toBeInTheDocument();
    page.api.delete("/api/container-loaded-items/1", { success: true });
    page.api.get("/api/containers/5/loaded-items", []);
    await page.user.click(screen.getByRole("button", { name: "Delete" }));
    expect(await screen.findByText(/^No loaded items\./)).toBeInTheDocument();
  });

  it("loads an empty list from the orders again", async () => {
    const page = await openVerification((api) => {
      api.get("/api/containers/5/loaded-items", []);
      api.post(POPULATE, respond(400, { message: "No purchase orders found for this container" }));
    });
    expect(await screen.findByText("No purchase orders found for this container")).toBeInTheDocument();
    page.api.post(POPULATE, { imported: 1, skipped: 2, replaced: 0, items: [{ ...loaded, itemName: null }] });
    await page.user.click(await screen.findByRole("button", { name: "Load from POs" }));
    expect(
      await screen.findByText(/1 current item lines loaded.*\(2 skipped - missing barcodes\)/)
    ).toBeInTheDocument();
    expect(screen.getByRole("row", { name: /^A1/ })).toHaveTextContent("A1-10");
  });

  it("does not try to load them without a connection", async () => {
    const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const page = await openVerification((api) => api.get("/api/containers/5/loaded-items", []));
    await page.user.click(await screen.findByRole("button", { name: "Load from POs" }));
    expect(await screen.findByText("Refresh requires a connection")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
    online.mockRestore();
  });

  it("imports the rows of a workbook that have a barcode", async () => {
    const page = await openVerification((api) =>
      api.post("/api/containers/5/import-loaded-items", { imported: 2, items: [loaded] })
    );
    const file = screen.getByLabelText("Import", { selector: "input" });
    await page.user.upload(
      file,
      await workbook([
        { Barcode: "D4", "Item Name": "Socks", Qty: 7, "Weight per Bale": 20, "Price per Bale": 12.5 },
        { Barcode: "", "Item Name": "No code", Qty: 1 },
        { Barcode: "E5" },
      ])
    );
    expect(await screen.findByText("2 items imported")).toBeInTheDocument();
    expect(page.sent("POST", "/api/containers/5/import-loaded-items")).toEqual([
      {
        items: [
          { barcode: "D4", itemName: "Socks", qty: 7, weightPerBale: "20", pricePerBale: "12.5" },
          { barcode: "E5", itemName: "", qty: 0, weightPerBale: "0", pricePerBale: "0" },
        ],
      },
    ]);
  });

  it("refuses an empty or unreadable file and reports a refused import", async () => {
    const page = await openVerification((api) =>
      api.post("/api/containers/5/import-loaded-items", respond(403, { message: "Access denied" }))
    );
    const file = screen.getByLabelText("Import", { selector: "input" });
    await page.user.upload(file, await workbook([{ "Item Name": "No code" }]));
    expect(await screen.findByText("No data found")).toBeInTheDocument();
    await page.user.upload(file, new File(["not a workbook"], "x.xlsx"));
    expect(await screen.findByText("Parse error")).toBeInTheDocument();
    expect(page.api.callsTo("POST", "/api/containers/5/import-loaded-items")).toEqual([]);
    await page.user.upload(file, await workbook([{ Barcode: "D4" }]));
    expect(await screen.findByText("Import error")).toBeInTheDocument();
  });
});
