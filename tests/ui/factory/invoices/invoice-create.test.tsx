/**
 * Factory Invoice Create: choosing a customer with an active proforma opens a
 * draft order (exact POST), the scanned bales and charges total on screen, and
 * finalize / scan / charge actions send exact requests.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { respond } from "../../pageHarness";
import { FILLED, TODAY, chooseCustomer, openCreate, startDraft } from "./invoiceCreatePage";

describe("Factory invoice create", () => {
  it("opens a draft order for a customer with an active proforma", async () => {
    const page = openCreate();
    expect(await screen.findByTestId("text-no-bales")).toHaveTextContent("No bales scanned yet");
    expect(screen.getByTestId("input-scan-code")).toBeDisabled();
    expect(screen.getByText("Select a customer with an active proforma first")).toBeInTheDocument();
    expect(screen.getByTestId("button-finalize")).toBeDisabled();

    await chooseCustomer(page, "Atlas Traders");
    expect(await screen.findByTestId("badge-draft-order")).toHaveTextContent("Draft #55");
    expect(screen.getByTestId("badge-active-proforma")).toHaveTextContent("PF-12 Atlas");
    expect(screen.getByText("2 price lines")).toBeInTheDocument();
    expect(page.writes()).toEqual([
      {
        method: "POST",
        path: "/api/factory/customer-orders",
        body: { companyId: 1, customerId: 3, orderDate: TODAY, proformaIdUsed: 12 },
      },
    ]);
    expect(screen.getByText("Select a location to start scanning")).toBeInTheDocument();
    expect(screen.getByTestId("select-customer")).toBeDisabled();
  });

  it("does not open a draft for a customer without an active proforma", async () => {
    const page = openCreate();
    await chooseCustomer(page, "Beta Mills");
    expect(await screen.findByTestId("text-no-proforma")).toHaveTextContent(
      "No active proforma found for this customer"
    );
    expect(screen.getByTestId("input-scan-code")).toBeDisabled();
    expect(page.writes()).toEqual([]);
  });

  it("groups scanned bales by article and totals bales, freight and other charges", async () => {
    const page = openCreate({ detail: FILLED });
    await startDraft(page);
    const ladies = await screen.findByTestId("group-article-A1");
    expect(ladies).toHaveTextContent("Qty: 2");
    expect(ladies).toHaveTextContent("Wt: 91.5");
    expect(ladies).toHaveTextContent("@120");
    expect(ladies).toHaveTextContent("240");
    // Kids Cotton is priced per kg on the proforma.
    expect(screen.getByTestId("group-article-K9")).toHaveTextContent("@2.500/kg");
    expect(screen.getByTestId("text-bale-price-3")).toHaveTextContent("125");
    expect(screen.getByTestId("badge-bale-count")).toHaveTextContent("3 bales");

    expect(screen.getByTestId("text-subtotal")).toHaveTextContent("365");
    expect(screen.getByTestId("text-summary-subtotal")).toHaveTextContent("365");
    expect(screen.getByTestId("text-summary-freight")).toHaveTextContent("300");
    expect(screen.getByTestId("text-summary-other")).toHaveTextContent("45.5");
    expect(screen.getByTestId("text-grand-total")).toHaveTextContent("710.5");
    expect(screen.getByTestId("text-total-bales")).toHaveTextContent("3");
    expect(screen.getByTestId("text-charge-amount-32")).toHaveTextContent("45.5");
  });

  it("scans a bale code at the chosen location with Enter", async () => {
    const page = openCreate({ api: (api) => api.post("/api/factory/customer-orders/55/bales", { ok: true }) });
    await startDraft(page);
    const scan = screen.getByTestId("input-scan-code");
    await waitFor(() => expect(scan).toBeEnabled());
    await page.user.type(scan, "  BALE-0042 {Enter}");
    await waitFor(() =>
      expect(page.sent("POST", "/api/factory/customer-orders/55/bales")).toEqual([
        { scanCode: "BALE-0042", locationId: 7 },
      ])
    );
    await waitFor(() => expect(scan).toHaveValue(""));
    // The draft reloads so the new bale shows.
    await waitFor(() => expect(page.api.callsTo("GET", "/api/factory/customer-orders/55")).toHaveLength(2));
  });

  it("shows the reason a scan was refused and clears the code", async () => {
    const page = openCreate({
      api: (api) =>
        api.post("/api/factory/customer-orders/55/bales", respond(400, { message: "Bale already sold" })),
    });
    await startDraft(page);
    await page.user.type(screen.getByTestId("input-scan-code"), "BALE-9{Enter}");
    expect(await screen.findByText("Scan Error")).toBeInTheDocument();
    expect(screen.getByText("Bale already sold")).toBeInTheDocument();
    expect(screen.getByTestId("input-scan-code")).toHaveValue("");
  });

  it("removes a scanned bale", async () => {
    const page = openCreate({
      detail: FILLED,
      api: (api) => api.delete("/api/factory/customer-orders/55/bales/:id", { ok: true }),
    });
    await startDraft(page);
    await page.user.click(await screen.findByRole("button", { name: "Remove bale REF-2" }));
    expect(await screen.findByText("Bale removed")).toBeInTheDocument();
    expect(page.writes().slice(1)).toEqual([
      { method: "DELETE", path: "/api/factory/customer-orders/55/bales/2", body: undefined },
    ]);
  });

  it("finalizes the invoice after confirming its totals", async () => {
    const page = openCreate({
      detail: FILLED,
      api: (api) => api.post("/api/factory/customer-orders/55/finalize", { ok: true }),
    });
    await startDraft(page);
    await page.user.click(await screen.findByTestId("button-finalize"));
    const dialog = await screen.findByRole("dialog", { name: "Finalize Invoice" });
    expect(dialog).toHaveTextContent("Are you sure you want to finalize this invoice for Atlas Traders?");
    expect(dialog).toHaveTextContent("Total Bales:3");
    expect(dialog).toHaveTextContent("Grand Total:710.5");
    await page.user.click(within(dialog).getByTestId("button-confirm-finalize"));
    expect(await screen.findByText("Invoice finalized")).toBeInTheDocument();
    expect(page.path()).toBe("/factory/sales/invoices/55");
    expect(page.writes().slice(1)).toEqual([
      { method: "POST", path: "/api/factory/customer-orders/55/finalize", body: undefined },
    ]);
  });

  it("closes the finalize dialog with the reason when finalizing fails", async () => {
    const page = openCreate({
      detail: FILLED,
      api: (api) => api.post("/api/factory/customer-orders/55/finalize", respond(400, { message: "Period closed" })),
    });
    await startDraft(page);
    await page.user.click(await screen.findByTestId("button-finalize"));
    await page.user.click(await screen.findByTestId("button-confirm-finalize"));
    expect(await screen.findByText("Finalize failed")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(page.path()).toBe("/factory/sales/new");
  });

  it("applies current prices to the scanned bales", async () => {
    const page = openCreate({
      detail: FILLED,
      api: (api) => api.post("/api/factory/customer-orders/55/reprice", { repriced: 3 }),
    });
    await startDraft(page);
    await page.user.click(await screen.findByTestId("button-apply-prices"));
    expect(await screen.findByText("Applied current prices to 3 bale(s)")).toBeInTheDocument();
    expect(page.writes().slice(1)).toEqual([
      { method: "POST", path: "/api/factory/customer-orders/55/reprice", body: undefined },
    ]);
  });

  it("moves an existing draft to a new date", async () => {
    const page = openCreate({
      route: "/factory/sales/new?orderId=55",
      api: (api) => api.patch("/api/factory/customer-orders/55/date", { ok: true }),
    });
    const date = await screen.findByLabelText("Date");
    await waitFor(() => expect(date).toHaveValue("2026-11-30"));
    expect(screen.getByTestId("select-customer")).toHaveTextContent("Atlas Traders");
    await page.user.clear(date);
    await page.user.type(date, "2026-12-01");
    await waitFor(() =>
      expect(page.sent("PATCH", "/api/factory/customer-orders/55/date").at(-1)).toEqual({ orderDate: "2026-12-01" })
    );
  });
});
