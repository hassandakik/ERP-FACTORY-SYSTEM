/** Stock Items for a user type that was granted single actions on the page, one by one. */
import { screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it } from "vitest";
import { captureDownloads, workbookBytes } from "../downloads";
import { openStockItems, waitForItems } from "../inventory/stockItemsPage";
import { respond, type RenderPageOptions } from "../pageHarness";

const TEMPLATE = "/api/stock-items/export-grade-category-template";
let downloads: ReturnType<typeof captureDownloads>;
beforeEach(() => (downloads = captureDownloads()));
afterEach(() => downloads.restore());

async function open(pageActionSignatures: string[], api?: RenderPageOptions["api"]) {
  const page = openStockItems({
    role: "Normal User",
    api: (fake) => {
      fake.get("/api/my-erp-pages", {
        fullAccess: false,
        pageKeys: ["stock-items"],
        hiddenErpCostFields: [],
        pageActionSignatures,
      });
      api?.(fake);
    },
  });
  await waitForItems();
  return page;
}

it("deletes one item at a time through the single-item request", async () => {
  const page = await open(["DELETE /api/stock-items/:id"], (api) => api.delete("/api/stock-items/:id", respond(204)));
  await waitFor(() => expect(screen.getByTestId("button-add-item")).toBeDisabled());
  await page.user.click(screen.getByTestId("checkbox-select-all"));
  expect(screen.getByTestId("button-delete-selected")).toBeDisabled();
  await page.user.click(screen.getByTestId("checkbox-1"));
  expect(screen.getByTestId("button-delete-selected")).toBeEnabled();
  await page.user.click(screen.getByTestId("button-delete-selected"));
  await page.user.click(screen.getByTestId("button-confirm-delete"));
  expect(await screen.findByText("Stock items deleted successfully")).toBeInTheDocument();
  expect(page.writes()).toEqual([{ method: "DELETE", path: "/api/stock-items/2", body: undefined }]);
});

it("saves the grade and category template, or says why it could not", async () => {
  let up = false;
  const page = await open([`GET ${TEMPLATE}`], (api) =>
    api.get(TEMPLATE, () =>
      up
        ? respond(200, workbookBytes(), { "Content-Type": "application/octet-stream" })
        : respond(400, { message: "Template is not ready" })
    )
  );
  const download = async () => {
    await page.user.click(screen.getByTestId("button-manage-dropdown"));
    expect(await screen.findByTestId("menu-export")).toHaveAttribute("aria-disabled", "true");
    await page.user.click(screen.getByRole("menuitem", { name: "Grade/category template" }));
  };
  await download();
  expect(await screen.findByText("Export failed")).toBeInTheDocument();
  up = true;
  await download();
  await waitFor(() => expect(downloads.names()).toEqual(["grade-category-template.xlsx"]));
});
