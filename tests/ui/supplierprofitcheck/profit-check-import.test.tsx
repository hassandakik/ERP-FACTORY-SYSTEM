/** Items brought in from Excel or typed in: what is read from the file, what is saved, and refusals. */
import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { workbookFile, type Cell } from "../inventory/importStockItemsPage";
import { choose, fill } from "../pageControls";
import { respond } from "../pageHarness";
import { BASE, item, openCheck } from "./profitCheckPage";

const LOOKUP = `${BASE}/import-by-codes`;
const BULK = `${BASE}/po-overrides/bulk`;
const found = {
  rows: [item(9, "Belts", { avgSellingPrice: 8, poPrice: null })],
  notFound: ["C77"],
  matches: [{ inputIndex: 0, inputCode: "C9", stockItemId: 9, code: "C9" }],
};
const order: Cell[][] = [
  ["Code", "Dubai Price", "Sell Price", "Qty"],
  ["C9", 5, 11, 40],
  ["C77", 1, 2, 3],
];

const chooseFile = async (page: Awaited<ReturnType<typeof openCheck>>, file: File) =>
  page.user.upload(screen.getByLabelText("Import Excel", { selector: "input" }), file);

describe("importing items from Excel", () => {
  it("reads cost and selling price from their own columns, and saves both", async () => {
    const page = await openCheck({
      api: (api) => {
        api.post(LOOKUP, found);
        api.put(BULK, {});
      },
    });
    await screen.findByTestId("row-item-1");
    await chooseFile(page, await workbookFile(order));
    const dialog = within(await screen.findByRole("dialog"));
    expect(await dialog.findByText("C77")).toBeInTheDocument();
    expect(dialog.getByRole("row", { name: /C9 Belts/ })).toHaveTextContent(/5.*11.*6/);
    await page.user.click(screen.getByTestId("button-confirm-import"));
    expect(await screen.findByText(/1 item\(s\) added to the analysis \(1 code\(s\) not found\)/)).toBeInTheDocument();
    expect(page.sent("POST", LOOKUP)[0]).toMatchObject({ codes: ["C9", "C77"], supplierId: 4 });
    await waitFor(() =>
      expect(page.sent("PUT", BULK)).toEqual([
        expect.objectContaining({ supplierId: 4, overrides: [{ stockItemId: 9, poPrice: 5, avgPrice: 11 }] }),
      ])
    );
    expect(await screen.findByTestId("row-item-9")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-clear-import"));
    expect(screen.queryByTestId("row-item-9")).toBeNull();
  });

  it("says when the imported prices were not saved", async () => {
    const page = await openCheck({
      api: (api) => {
        api.post(LOOKUP, found);
        api.put(BULK, respond(409, { message: "Prices are locked" }));
      },
    });
    await chooseFile(page, await workbookFile(order));
    // An opening dialog blocks the page first and accepts clicks one render later.
    await waitFor(() => {
      expect(screen.getByTestId("button-confirm-import")).toBeEnabled();
      expect(getComputedStyle(screen.getByTestId("button-confirm-import")).pointerEvents).not.toBe("none");
    });
    await page.user.click(screen.getByTestId("button-confirm-import"));
    expect(await screen.findByText("Imported prices were not saved")).toBeInTheDocument();
  });

  it("refuses files without rows or codes, and a lookup the server refuses", async () => {
    const page = await openCheck({ api: (api) => api.post(LOOKUP, respond(400, { message: "Too many codes" })) });
    await chooseFile(page, await workbookFile([["Code"]]));
    expect(await screen.findByText("The Excel file has no data rows.")).toBeInTheDocument();
    await chooseFile(
      page,
      await workbookFile([
        ["Code", "Qty"],
        ["", 4],
      ])
    );
    expect(await screen.findByText("No valid codes found")).toBeInTheDocument();
    expect(page.sent("POST", LOOKUP)).toEqual([]);
    await chooseFile(page, await workbookFile(order));
    expect(await screen.findByText("Too many codes")).toBeInTheDocument();
    expect(screen.getByTestId("button-confirm-import")).toBeDisabled();
    await page.user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("explains that no code is known", async () => {
    const page = await openCheck({
      api: (api) => api.post(LOOKUP, { rows: [], notFound: ["C9", "C77"], matches: [] }),
    });
    await chooseFile(page, await workbookFile(order));
    expect(await screen.findByText(/None of the codes matched/)).toBeInTheDocument();
    expect(screen.getByTestId("button-confirm-import")).toBeDisabled();
  });
});

describe("adding a stock item", () => {
  it("creates the item for this supplier, and shows a refusal first", async () => {
    const url = `${BASE}/add-stock-item`;
    const page = await openCheck({ api: (api) => api.post(url, respond(409, { message: "Code exists" })) });
    await page.user.click(await screen.findByTestId("button-add-item"));
    fill("input-new-item-code", "bag-1");
    expect(screen.getByTestId("button-confirm-add-item")).toBeDisabled();
    fill("input-new-item-name", " Bag ");
    await choose(page, "select-new-item-group", "Bags");
    fill("input-new-item-dubai-price", "4.5");
    fill("input-new-item-avg-sell", "9");
    await page.user.click(screen.getByTestId("button-confirm-add-item"));
    expect(await screen.findByText("Code exists")).toBeInTheDocument();
    page.api.post(url, { id: 50 });
    await page.user.click(screen.getByTestId("button-confirm-add-item"));
    expect(await screen.findByText("The item is now included in the analysis.")).toBeInTheDocument();
    expect(page.sent("POST", url).at(-1)).toEqual(
      expect.objectContaining({
        code: "BAG-1",
        name: "Bag",
        supplierId: 4,
        stockGroupId: 8,
        dubaiPrice: 4.5,
        avgSellPrice: 9,
      })
    );
  });

  it("starts empty again after it was cancelled", async () => {
    const page = await openCheck();
    await page.user.click(await screen.findByTestId("button-add-item"));
    fill("input-new-item-code", "bag-1");
    await page.user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await page.user.click(screen.getByTestId("button-add-item"));
    expect(await screen.findByTestId("input-new-item-code")).toHaveValue("");
  });
});
