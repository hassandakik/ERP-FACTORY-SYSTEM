/**
 * Pending invoice verification: finalizing previews the bales, warns about
 * unpriced items, and posts the chosen invoice date; Return to Loading posts
 * once. Each sends exactly one request, or none when the user backs out.
 */
import { defined } from "@shared/defined";
import { screen, waitFor, within } from "@testing-library/react";
import { respond } from "../../pageHarness";
import { ORDER, openVerify, verification, verifyAction } from "./pendingVerifyPage";

const PREVIEW = {
  baleCount: 2,
  totalBalesInOrder: 20,
  bales: [
    {
      id: 1,
      baleReference: "R-1",
      productName: "Ladies Mix",
      weightKg: 45.5,
      locationName: "Main Yard",
      status: "IN_STOCK",
    },
    { id: 2, baleReference: "R-2", productName: "Shoes", weightKg: 45, locationName: "Main Yard", status: "IN_STOCK" },
  ],
};

describe("Pending invoice finalize", () => {
  it("warns about unpriced items, then finalizes on the chosen date", async () => {
    const page = openVerify({
      api: (api) => api.get(`${ORDER}/finalize-preview`, PREVIEW).post(`${ORDER}/finalize`, { ok: true }),
    });
    await page.user.click(await screen.findByTestId("button-finalize-invoice"));
    const warning = await screen.findByRole("dialog", { name: "1 Item with No Price" });
    expect(warning).toHaveTextContent("Extra Item");
    await page.user.click(within(warning).getByTestId("button-price-warning-proceed"));

    const preview = await screen.findByRole("dialog", { name: "Finalize Invoice Preview" });
    expect(within(preview).getByTestId("row-preview-bale-1")).toHaveTextContent("R-1Ladies Mix45.5Main Yard");
    const date = within(preview).getByTestId("input-invoice-date");
    await page.user.clear(date);
    await page.user.type(date, "2026-11-30");
    await page.user.click(within(preview).getByTestId("button-confirm-finalize"));

    expect(await screen.findByText("Invoice finalized")).toBeInTheDocument();
    expect(page.writes()).toEqual([{ method: "POST", path: `${ORDER}/finalize`, body: { txDate: "2026-11-30" } }]);
    expect(page.path()).toBe("/factory/sales/invoices/88");
  });

  it("goes straight to the preview when every item is priced, and sends nothing on cancel", async () => {
    const priced = verification();
    priced.loadedItems = priced.loadedItems.filter((item) => item.articleCode !== "D4");
    const page = openVerify({
      summary: priced,
      api: (api) => api.get(`${ORDER}/finalize-preview`, { baleCount: 0, totalBalesInOrder: 20, bales: [] }),
    });
    await page.user.click(await screen.findByTestId("button-finalize-invoice"));
    const preview = await screen.findByRole("dialog", { name: "Finalize Invoice Preview" });
    expect(within(preview).getByTestId("text-preview-none")).toHaveTextContent(
      "No bales are currently in stock for this order."
    );
    await page.user.click(within(preview).getByTestId("button-cancel-finalize"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(page.writes()).toEqual([]);
  });

  it("lets the user go back to fix prices", async () => {
    const page = openVerify({ api: (api) => api.get(`${ORDER}/finalize-preview`, PREVIEW) });
    await page.user.click(await screen.findByTestId("button-finalize-invoice"));
    await page.user.click(await screen.findByTestId("button-price-warning-back"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(page.writes()).toEqual([]);
  });

  it("explains a preview that cannot load", async () => {
    const page = openVerify({ api: (api) => api.get(`${ORDER}/finalize-preview`, respond(500, { message: "down" })) });
    await page.user.click(await screen.findByTestId("button-finalize-invoice"));
    expect(await screen.findByText("Preview failed")).toBeInTheDocument();
    expect(screen.getByText("Failed to fetch preview")).toBeInTheDocument();
  });

  it("shows the reason a finalize was refused and stays on the page", async () => {
    const page = openVerify({
      api: (api) =>
        api
          .get(`${ORDER}/finalize-preview`, PREVIEW)
          .post(`${ORDER}/finalize`, respond(400, { message: "Period closed" })),
    });
    await page.user.click(await screen.findByTestId("button-finalize-invoice"));
    await page.user.click(await screen.findByTestId("button-price-warning-proceed"));
    await page.user.click(await screen.findByTestId("button-confirm-finalize"));
    expect(await screen.findByText("Finalize failed")).toBeInTheDocument();
    expect(page.path()).toBe("/factory/sales/pending-invoices/88/verify");
  });

  it("returns a verified order to loading after confirmation", async () => {
    const page = openVerify({ api: (api) => api.post(`${ORDER}/return-to-loading`, { ok: true }) });
    await verifyAction(page, "menu-return-to-loading");
    const dialog = await screen.findByRole("dialog", { name: "Return to Loading" });
    await page.user.click(within(dialog).getByTestId("button-confirm-return"));
    expect(await screen.findByText("Returned to loading")).toBeInTheDocument();
    expect(page.writes()).toEqual([{ method: "POST", path: `${ORDER}/return-to-loading`, body: undefined }]);
    expect(page.path()).toBe("/factory/invoicing?tab=invoices");
  });

  it("explains a refused return and sends nothing when cancelled", async () => {
    const page = openVerify({
      api: (api) => api.post(`${ORDER}/return-to-loading`, respond(409, { message: "Already invoiced" })),
    });
    await verifyAction(page, "menu-return-to-loading");
    await page.user.click(await screen.findByTestId("button-cancel-return"));
    expect(page.writes()).toEqual([]);
    await verifyAction(page, "menu-return-to-loading");
    await page.user.click(await screen.findByTestId("button-confirm-return"));
    expect(await screen.findByText("Return failed")).toBeInTheDocument();
  });

  it("lets developers mark the bales of an invoiced order as sold", async () => {
    const page = openVerify({
      role: "Developer",
      order: { ...defined(verification().order, "verification().order"), invoiceNumber: "INV-88", charges: [] },
      api: (api) => api.post(`${ORDER}/force-sync-bale-status`, { ok: true }),
    });
    await page.user.click(await screen.findByTestId("button-fix-bale-status"));
    await page.user.click(await screen.findByTestId("button-confirm-fix-bales"));
    expect(await screen.findByText("Bales fixed")).toBeInTheDocument();
    expect(page.writes()).toEqual([{ method: "POST", path: `${ORDER}/force-sync-bale-status`, body: undefined }]);
  });
});
