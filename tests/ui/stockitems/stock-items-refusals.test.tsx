/** Stock Items: what the person sees when the server refuses a change, and what cancelling keeps. */
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { captureDownloads } from "../downloads";
import { choose, manage, openStockItems, waitForItems } from "../inventory/stockItemsPage";
import { answer, fill } from "../pageControls";
import { respond, type RenderPageOptions } from "../pageHarness";

const refuse = respond(400, { message: "Refused by server" });
const refused = async () => expect(await screen.findByText("Refused by server")).toBeInTheDocument();
async function open(api?: RenderPageOptions["api"]) {
  const page = openStockItems({ confirmHost: true, api });
  await waitForItems();
  return page;
}
const key = (testId: string, name: string) => fireEvent.keyDown(screen.getByTestId(testId), { key: name });

describe("checked items", () => {
  it("keeps the selection when a delete is refused", async () => {
    const page = await open((api) => api.post("/api/stock-items/bulk-delete", refuse));
    await page.user.click(screen.getByTestId("checkbox-1"));
    await page.user.click(screen.getByTestId("button-delete-selected"));
    expect(screen.getByTestId("dialog-confirm-delete")).toHaveTextContent("delete 1 stock item?");
    await page.user.click(screen.getByTestId("button-confirm-delete"));
    await refused();
    expect(page.sent("POST", "/api/stock-items/bulk-delete")).toEqual([{ ids: [1] }]);
    expect(screen.getByTestId("button-delete-selected")).toHaveTextContent("Delete 1");
  });

  it("keeps the category dialog open when the assignment is refused", async () => {
    const page = await open((api) => api.post("/api/stock-items/bulk-assign-category", refuse));
    await page.user.click(screen.getByTestId("checkbox-2"));
    await page.user.click(screen.getByTestId("button-assign-category"));
    await choose(page, "Category", "Winter");
    await page.user.click(screen.getByTestId("button-confirm-assign-category"));
    await refused();
    expect(screen.getByTestId("dialog-assign-category")).toBeInTheDocument();
  });
});

describe("adjusting stock", () => {
  async function fillAdjustment(page: Awaited<ReturnType<typeof open>>, quantity: string) {
    await manage(page, "menu-adjust-stock");
    await screen.findByTestId("dialog-adjust-stock");
    await choose(page, "Stock Item", "A1 - Apple");
    await choose(page, "Location", "WH - Warehouse");
    fill("input-adjust-quantity", quantity);
    await page.user.click(screen.getByTestId("button-adjust-confirm"));
  }

  it("refuses a zero quantity before sending anything", async () => {
    const page = await open();
    await fillAdjustment(page, "0");
    expect(await screen.findByText("Please enter a valid quantity greater than 0")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
    await page.user.click(screen.getByTestId("button-adjust-cancel"));
    await waitFor(() => expect(screen.queryByTestId("dialog-adjust-stock")).toBeNull());
  });

  it("keeps what was typed when the server refuses", async () => {
    const page = await open((api) => api.post("/api/inventory/quick-adjust", refuse));
    await fillAdjustment(page, "4");
    await refused();
    expect(screen.getByTestId("input-adjust-quantity")).toHaveValue("4");
    expect(screen.getByTestId("button-adjust-confirm")).toHaveTextContent("Add Stock");
  });
});

describe.each([
  { kind: "category", path: "/api/stock-categories", open: "menu-manage-categories", id: 3, name: "Summer" },
  { kind: "grade", path: "/api/stock-grades", open: "menu-manage-grades", id: 2, name: "Grade A" },
])("managing a $kind", ({ kind, path, open: item, id, name }) => {
  it("adds and renames from the keyboard, ignoring blanks", async () => {
    const page = await open((api) => api.post(path, {}).patch(`${path}/:id`, {}));
    await manage(page, item);
    const add = await screen.findByTestId(`input-new-${kind}`);
    fill(add, "  ");
    fireEvent.keyDown(add, { key: "Enter" });
    fill(add, " Fresh ");
    fireEvent.keyDown(add, { key: "Enter" });
    await waitFor(() => expect(page.sent("POST", path)).toEqual([{ name: "Fresh" }]));

    await page.user.click(screen.getByTestId(`button-edit-${kind}-${id}`));
    fill(`input-edit-${kind}-${id}`, " ");
    key(`input-edit-${kind}-${id}`, "Enter");
    await page.user.click(screen.getByTestId(`button-save-${kind}-${id}`));
    fill(`input-edit-${kind}-${id}`, "Renamed ");
    key(`input-edit-${kind}-${id}`, "Enter");
    await waitFor(() => expect(page.sent("PATCH", `${path}/${id}`)).toEqual([{ name: "Renamed" }]));
  });

  it("puts the old name back on Escape or Cancel", async () => {
    const page = await open();
    await manage(page, item);
    for (const cancel of ["key", "button"]) {
      await page.user.click(await screen.findByTestId(`button-edit-${kind}-${id}`));
      fill(`input-edit-${kind}-${id}`, "Mistake");
      if (cancel === "key") key(`input-edit-${kind}-${id}`, "Escape");
      else await page.user.click(screen.getByTestId(`button-cancel-${kind}-${id}`));
      expect(screen.queryByTestId(`input-edit-${kind}-${id}`)).toBeNull();
    }
    expect(screen.getByTestId(`dialog-manage-${kind === "grade" ? "grades" : "categories"}`)).toHaveTextContent(name);
    expect(page.writes()).toEqual([]);
  });

  it("reports a refused delete, and sends none without confirmation", async () => {
    const page = await open((api) => api.delete(`${path}/:id`, refuse));
    await manage(page, item);
    await page.user.click(await screen.findByTestId(`button-delete-${kind}-${id}`));
    await answer(page, "Cancel");
    expect(page.writes()).toEqual([]);
    await page.user.click(screen.getByTestId(`button-delete-${kind}-${id}`));
    await answer(page, /delete|confirm|continue/i);
    await refused();
    expect(page.writes()).toHaveLength(1);
  });

  it("invites the first one when there are none", async () => {
    const page = await open((api) => api.get(path, []));
    await manage(page, item);
    expect(await screen.findByText(/yet\. Add one below\./)).toBeInTheDocument();
  });
});

describe("downloads", () => {
  let downloads: ReturnType<typeof captureDownloads>;
  beforeEach(() => (downloads = captureDownloads()));
  afterEach(() => {
    downloads.restore();
    vi.restoreAllMocks();
  });

  it("does not try to export while offline", async () => {
    const page = await open();
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    for (const item of ["menu-export", "menu-export-sales-history"]) {
      await manage(page, item);
      expect(await screen.findByText("Exports require a connection")).toBeInTheDocument();
    }
    expect(downloads.files).toHaveLength(0);
  });

  it("says when no item matches the export", async () => {
    const page = await open();
    page.api.get("/api/stock-items", { data: [], page: 1, pageSize: 250, total: 0, totalPages: 0 });
    page.api.get("/api/stock-items/all-code-aliases", []);
    await manage(page, "menu-export");
    expect(await screen.findByText("No items match the current filters.")).toBeInTheDocument();
  });
});
