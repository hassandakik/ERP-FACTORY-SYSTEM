/** Bulk rename and bulk merge of stock items. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { BulkRenameTab } from "@/pages/settings/BulkRenameTab";
import { BulkMergeStockItemsCard } from "@/pages/settings/datatoolstab/components/BulkMergeStockItemsCard";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";
import { captureDownloads, sheetRows, workbookFile } from "./workbooks";

afterEach(() => vi.restoreAllMocks());

const RENAME = "/api/stock-items/bulk-rename";
const MERGE = "/api/stock-items/bulk-merge";
const items = [
  { id: 1, code: "A", name: "Shirt red" },
  { id: 2, code: "B", name: "Shirt blue" },
  { id: 3, code: null, name: "Shirt green" },
  { id: 4, code: "D", name: "Tshirts" },
  { id: 5, code: "E", name: "Jeans" },
];

describe("bulk rename", () => {
  function open(api?: RenderPageOptions["api"]) {
    return renderPage(<BulkRenameTab />, {
      role: "Admin",
      api: (fake) => {
        fake.get("/api/stock-items/light", items);
        api?.(fake);
      },
    });
  }
  type Page = ReturnType<typeof open>;
  async function search(page: Page, find: string, replace = "Top") {
    await page.user.type(screen.getByLabelText("Find Text"), find);
    await page.user.type(screen.getByLabelText("Replace With"), replace);
    await page.user.click(screen.getByTestId("button-bulk-search"));
  }

  it("finds every matching item, not every other one", async () => {
    const page = open();
    await search(page, "shirt");
    expect(await screen.findByTestId("text-match-count")).toHaveTextContent("4 item(s) found, 4 selected");
    expect(screen.getByTestId("text-item-preview-2")).toHaveTextContent("Top blue");
    expect(screen.getByTestId("text-item-preview-4")).toHaveTextContent("TTops");
  });

  it("honours whole word and case, and treats symbols literally", async () => {
    const page = open();
    await page.user.click(screen.getByLabelText("Whole word only"));
    await search(page, "shirt");
    expect(await screen.findByTestId("text-match-count")).toHaveTextContent("3 item(s) found");
    await page.user.click(screen.getByLabelText("Case insensitive"));
    await page.user.click(screen.getByTestId("button-bulk-search"));
    expect(await screen.findByText("No matches")).toBeInTheDocument();
    await page.user.clear(screen.getByLabelText("Find Text"));
    await page.user.type(screen.getByLabelText("Find Text"), "S.*");
    await page.user.click(screen.getByTestId("button-bulk-search"));
    await waitFor(() => expect(page.api.callsTo("GET", "/api/stock-items/light")).toHaveLength(3));
    expect(screen.queryByTestId("text-match-count")).toBeNull();
  });

  it("renames only the ticked items after confirming, and lists the ones that failed", async () => {
    const page = open((api) =>
      api.post(RENAME, { updated: 1, failures: [{ name: "Shirt blue", reason: "name taken" }] })
    );
    await search(page, "Shirt");
    await page.user.click(await screen.findByTestId("button-clear-all"));
    expect(screen.getByTestId("button-apply-rename")).toBeDisabled();
    await page.user.click(screen.getByTestId("button-select-all"));
    await page.user.click(screen.getByRole("checkbox", { name: "Shirt green" }));
    await page.user.click(screen.getByRole("checkbox", { name: "Tshirts" }));
    await page.user.click(screen.getByTestId("button-apply-rename"));
    expect(await screen.findByText("Rename 2 items?")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-cancel-rename"));
    expect(page.writes()).toEqual([]);
    await page.user.click(screen.getByTestId("button-apply-rename"));
    await page.user.click(await screen.findByTestId("button-confirm-rename"));
    expect(await screen.findByText("Shirt blue: name taken")).toBeInTheDocument();
    expect(page.sent("POST", RENAME)).toEqual([
      { findText: "Shirt", replaceWith: "Top", itemIds: [1, 2], wholeWordOnly: false, caseInsensitive: true },
    ]);
    expect(screen.getByLabelText("Find Text")).toHaveValue("");
  });

  it("keeps the selection when the rename is refused, and reports a failed search", async () => {
    let up = true;
    const page = open((api) => {
      api.get("/api/stock-items/light", () => (up ? items : respond(500, { message: "down" })));
      api.post(RENAME, respond(403, { message: "Not allowed" }));
    });
    await search(page, "Jeans");
    await page.user.click(await screen.findByTestId("button-apply-rename"));
    await page.user.click(await screen.findByTestId("button-confirm-rename"));
    expect(await screen.findByText(/Not allowed/)).toBeInTheDocument();
    expect(screen.getByTestId("text-match-count")).toHaveTextContent("1 selected");
    up = false;
    await page.user.click(screen.getByTestId("button-bulk-search"));
    expect(await screen.findByText("Search failed")).toBeInTheDocument();
  });
});

describe("bulk merge from Excel", () => {
  const open = (api?: RenderPageOptions["api"]) =>
    renderPage(<BulkMergeStockItemsCard />, { role: "Admin", api: (fake) => api?.(fake) });
  const upload = async (page: ReturnType<typeof open>, rows: unknown[][]) =>
    page.user.upload(screen.getByTestId("input-bulk-merge-file"), await workbookFile(rows, "pairs.xlsx"));

  it("merges the complete pairs and shows the ones that did not merge", async () => {
    const page = open((api) =>
      api.post(MERGE, {
        results: [
          { oldCode: "A1", keepCode: "B1", status: "success" },
          { oldCode: "A2", keepCode: "B2", status: "skipped", reason: "Already merged" },
          { oldCode: "A3", keepCode: "B3", status: "error" },
        ],
      })
    );
    await upload(page, [
      ["old_code", "keep_code"],
      ["A1", "B1"],
      ["A2", "B2"],
      ["A3", "B3"],
      ["orphan", ""],
    ]);
    await page.user.click(await screen.findByRole("button", { name: "Merge 3 pairs" }));
    expect(await screen.findByText("Already merged")).toBeInTheDocument();
    expect(screen.getByText("Bulk merge done — 1 of 3 merged")).toBeInTheDocument();
    expect(page.sent("POST", MERGE)).toEqual([
      {
        pairs: [
          { oldCode: "A1", keepCode: "B1" },
          { oldCode: "A2", keepCode: "B2" },
          { oldCode: "A3", keepCode: "B3" },
        ],
      },
    ]);
    await page.user.click(screen.getByTestId("button-bulk-merge-done"));
    expect(screen.queryByText("Already merged")).toBeNull();
  });

  it("shows the first 20 pairs of a long file and clears it without sending", async () => {
    const page = open();
    await upload(page, [["OLD_CODE", "KEEP_CODE"], ...Array.from({ length: 23 }, (_, i) => [`O${i}`, `K${i}`])]);
    expect(await screen.findByText("…and 3 more rows")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-bulk-merge-reset"));
    expect(screen.queryByText("File: pairs.xlsx")).toBeNull();
    expect(page.writes()).toEqual([]);
  });

  it("explains a file without the two columns, and a refused merge", async () => {
    const page = open((api) => api.post(MERGE, respond(500, { message: "Merge service unavailable" })));
    await upload(page, [
      ["from", "to"],
      ["A1", "B1"],
    ]);
    expect(await screen.findByText(/No valid rows found/)).toBeInTheDocument();
    await upload(page, [
      ["old_code", "keep_code"],
      ["A1", "B1"],
    ]);
    await page.user.click(await screen.findByRole("button", { name: "Merge 1 pair" }));
    expect(await screen.findByText(/Merge service unavailable/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Merge 1 pair" })).toBeEnabled();
  });

  it("downloads a template with the expected columns", async () => {
    const files = captureDownloads();
    const page = open();
    await page.user.click(screen.getByTestId("button-bulk-merge-template"));
    await waitFor(() => expect(files).toHaveLength(1));
    expect((await sheetRows(files[0].blob))[0]).toEqual(["old_code", "keep_code"]);
  });
});
