/**
 * Pending invoice verification: the loaded-vs-proforma comparison, the bale and
 * weight still to load, loaded prices (per bale and per kg), the status
 * filters, and what each status and role can do.
 */
import { screen, within } from "@testing-library/react";
import { openVerify, orderDetail, verification, verifyAction } from "./pendingVerifyPage";

const cells = (testId: string) =>
  within(screen.getByTestId(testId))
    .getAllByRole("cell")
    .map((cell) => cell.textContent?.trim());

describe("Pending invoice verification", () => {
  it("totals what was loaded and what is still to load", async () => {
    openVerify();
    expect(await screen.findByTestId("text-total-loaded-bales")).toHaveTextContent("20 bales");
    expect(screen.getByTestId("text-total-weight")).toHaveTextContent("900 kg");
    // B2: 3 short at its in-stock 45 kg average; C3: 4 missing at the 45 kg loaded average.
    expect(screen.getByTestId("text-total-not-loaded-bales")).toHaveTextContent("7 bales");
    expect(screen.getByTestId("text-total-not-loaded-weight")).toHaveTextContent("315 kg");
    expect(screen.getByTestId("badge-order-status")).toHaveTextContent("Verified");
  });

  it("lists only mismatches, overloaded first, with remaining and stock", async () => {
    openVerify();
    await screen.findByTestId("row-proforma-A1");
    const order = screen.getAllByTestId(/^row-proforma-/).map((row) => row.dataset.testid);
    expect(order).toEqual(["row-proforma-A1", "row-proforma-B2", "row-proforma-D4", "row-proforma-C3"]);
    expect(cells("row-proforma-A1")).toEqual(["A1", "Ladies Mix", "10", "12", "+2", "Over Loaded", "3"]);
    expect(cells("row-proforma-B2")).toEqual(["B2", "Kids Cotton", "8", "5", "3", "Under Loaded", "4"]);
    expect(cells("row-proforma-D4")).toEqual(["D4", "Extra Item", "0", "1", "+1", "Not in Proforma", "2"]);
    expect(cells("row-proforma-C3")).toEqual(["C3", "Mens Shirts", "4", "0", "4", "Missing", "0"]);
    expect(screen.queryByTestId("row-proforma-E5")).toBeNull();
  });

  it("filters mismatches by status and clears the filter", async () => {
    const page = openVerify();
    await screen.findByTestId("row-proforma-A1");
    await page.user.click(screen.getByTestId("filter-status-missing_from_loaded"));
    await page.user.click(screen.getByTestId("filter-status-under_loaded"));
    expect(screen.getAllByTestId(/^row-proforma-/).map((row) => row.dataset.testid)).toEqual([
      "row-proforma-B2",
      "row-proforma-C3",
    ]);
    await page.user.click(screen.getByTestId("filter-status-under_loaded"));
    expect(screen.getAllByTestId(/^row-proforma-/)).toHaveLength(1);
    await page.user.click(screen.getByTestId("filter-clear"));
    expect(screen.getAllByTestId(/^row-proforma-/)).toHaveLength(4);
  });

  it("prices loaded bales per bale and per kg, falling back to the proforma kg rate", async () => {
    openVerify();
    await screen.findByTestId("row-loaded-A1");
    expect(cells("row-loaded-A1")).toEqual(["A1", "Ladies Mix", "12", "540", "120", "1440", "3"]);
    // B2 was loaded before repricing: 200 kg at the proforma's 2.5 per kg.
    expect(cells("row-loaded-B2")).toEqual(["B2", "Kids Cotton", "5", "200", "2.5", "500", "4"]);
    expect(cells("row-loaded-E5")).toEqual(["E5", "Shoes", "2", "90", "150", "300", "0"]);
  });

  it("says when everything matched and nothing was loaded", async () => {
    openVerify({
      summary: verification({
        proformaLines: [],
        loadedItems: [],
        comparison: [],
        totalLoadedBales: 0,
        totalLoadedWeight: 0,
      }),
    });
    expect(await screen.findByTestId("text-no-proforma-mismatches")).toHaveTextContent(
      "All expected container items matched - no mismatches"
    );
    expect(screen.getByTestId("text-no-loaded")).toHaveTextContent("No loaded bales");
    expect(screen.getByTestId("text-total-not-loaded-weight")).toHaveTextContent("0 kg");
  });

  it("opens the stock list for an article with stock", async () => {
    const page = openVerify();
    await page.user.click(await screen.findByTestId("button-stock-detail-B2"));
    expect(page.path()).toMatch(/^\/factory\/stock-bale-list\?articleCode=B2&productName=Kids\+Cotton&back=/);
  });

  it("shows the linked proforma's original lines", async () => {
    const page = openVerify({
      api: (api) =>
        api.get("/api/factory/customer-proformas/12", {
          name: "PF-12 Atlas",
          lines: [{ articleCode: "A1", productName: "Ladies Mix", quantity: 10, pricePerBale: "120.50" }],
        }),
    });
    await verifyAction(page, "menu-view-proforma");
    const dialog = await screen.findByRole("dialog", { name: "Proforma: PF-12 Atlas" });
    expect(await within(dialog).findByTestId("row-view-proforma-A1")).toHaveTextContent("A1Ladies Mix10$120.5");
    await page.user.click(within(dialog).getByTestId("button-close-view-proforma"));
  });

  it("says when no proforma is linked", async () => {
    const page = openVerify({
      order: orderDetail({ proformaIdUsed: null }),
      summary: verification({ order: { ...orderDetail({ proformaIdUsed: null }), charges: [] } }),
    });
    await verifyAction(page, "menu-view-proforma");
    expect(await screen.findByTestId("text-no-proforma-linked")).toHaveTextContent(
      "No proforma is linked to this order."
    );
  });

  it("allows all four pricing actions while loading without finalize", async () => {
    const loading = orderDetail({ status: "LOADING" });
    const page = openVerify({ order: loading, summary: verification({ order: { ...loading, charges: [] } }) });
    expect(await screen.findByTestId("badge-order-status")).toHaveTextContent("Loading");
    expect(screen.queryByTestId("button-finalize-invoice")).toBeNull();
    expect(screen.getByTestId("row-charge-61")).toHaveTextContent("1200");
    await page.user.click(screen.getByTestId("button-verification-actions"));
    expect(await screen.findByTestId("menu-return-to-loading")).toBeInTheDocument();
    expect(screen.getByTestId("menu-apply-selling-prices")).toBeInTheDocument();
    expect(screen.getByTestId("menu-apply-production-prices")).toBeInTheDocument();
    expect(screen.getByTestId("menu-apply-saved-agreed-prices")).toBeInTheDocument();
    expect(screen.getByTestId("menu-apply-proforma-prices")).toBeInTheDocument();
  });

  it("tells developers when counts come from order lines and offers recovery", async () => {
    const page = openVerify({ role: "Developer", summary: verification({ dataSource: "order_lines" }) });
    expect(await screen.findByTestId("panel-order-lines-fallback")).toHaveTextContent(
      "Bale counts sourced from order summary"
    );
    await page.user.click(screen.getByTestId("button-recover-bales-from-notice"));
    expect(await screen.findByRole("dialog", { name: "Recover Bales (Admin)" })).toBeInTheDocument();
  });

  it("lets View Only users review but not change or finalize", async () => {
    const page = openVerify({ role: "View Only" });
    await screen.findByTestId("row-loaded-A1");
    expect(screen.queryByTestId("button-finalize-invoice")).toBeNull();
    expect(screen.getByTestId("button-save-container")).toBeDisabled();
    expect(screen.getByTestId("button-remove-charge-61")).toBeDisabled();
    expect(screen.getByRole("button", { name: "Add Charge" })).toBeDisabled();
    // Prices are for admins and owners.
    expect(screen.queryByRole("columnheader", { name: "Total Price" })).toBeNull();
    await page.user.click(screen.getByTestId("button-verification-actions"));
    expect(await screen.findByTestId("menu-return-to-loading")).toHaveAttribute("data-disabled");
    expect(screen.queryByTestId("menu-apply-production-prices")).toBeNull();
    expect(page.writes()).toEqual([]);
  });
});
