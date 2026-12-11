/**
 * Pending invoice verification edits: container info, charges, repricing,
 * bale recovery and exports, each with one exact request (or file) and
 * nothing sent while a required field is missing.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { vi } from "vitest";
import { respond } from "../../pageHarness";
import { serveFile } from "./factoryTestKit";
import { ORDER, openVerify, orderDetail, verification, verifyAction } from "./pendingVerifyPage";

const downloads = vi.hoisted(() => ({ downloadBlob: vi.fn() }));
vi.mock("@/lib/downloadBlob", () => downloads);
beforeEach(() => downloads.downloadBlob.mockReset());

const EMPTY = verification({ loadedItems: [], comparison: [], totalLoadedBales: 0, totalLoadedWeight: 0 });

describe("Pending invoice verification edits", () => {
  it("saves the container and shipping details", async () => {
    const page = openVerify({ api: (api) => api.post(`${ORDER}/assign-container`, { bookingInfo: "BK-56" }) });
    const container = await screen.findByTestId("input-container-number");
    await waitFor(() => expect(container).toHaveValue("MSCU7654321"));
    await page.user.clear(screen.getByTestId("input-booking-info"));
    await page.user.type(screen.getByTestId("input-booking-info"), "BK-56");
    await page.user.type(screen.getByTestId("input-container-notes"), "Seal 9");
    await page.user.click(screen.getByTestId("button-save-container"));
    expect(await screen.findByText("Container info saved")).toBeInTheDocument();
    expect(page.writes()).toEqual([
      {
        method: "POST",
        path: `${ORDER}/assign-container`,
        body: {
          containerNumber: "MSCU7654321",
          shippingCompany: "MSC",
          containerNotes: "Seal 9",
          bookingInfo: "BK-56",
          destination: "Lubumbashi",
        },
      },
    ]);
  });

  it("adds freight with only an amount", async () => {
    const page = openVerify({ api: (api) => api.post(`${ORDER}/charges`, { id: 62 }) });
    const add = await screen.findByRole("button", { name: "Add Charge" });
    expect(add).toBeDisabled();
    await page.user.type(screen.getByTestId("input-charge-amount"), "350");
    await page.user.click(add);
    expect(await screen.findByText("Charge added")).toBeInTheDocument();
    expect(page.writes()).toEqual([
      { method: "POST", path: `${ORDER}/charges`, body: { name: "Freight", amount: 350, chargeType: "FREIGHT" } },
    ]);
  });

  it("needs an account and a name for other charges", async () => {
    const page = openVerify({ api: (api) => api.post(`${ORDER}/charges`, { id: 63 }) });
    await page.user.click(await screen.findByRole("combobox", { name: "Type" }));
    await page.user.click(await screen.findByRole("option", { name: "Other" }));
    await page.user.type(screen.getByTestId("input-charge-amount"), "80");
    const add = screen.getByRole("button", { name: "Add Charge" });
    expect(add).toBeDisabled();
    await page.user.click(screen.getByTestId("select-charge-account"));
    await page.user.click(await screen.findByTestId("option-account-10"));
    await page.user.click(add);
    expect(page.writes()).toEqual([]);
    await page.user.type(screen.getByTestId("input-charge-name"), "Handling");
    await page.user.click(add);
    await waitFor(() =>
      expect(page.writes()).toEqual([
        {
          method: "POST",
          path: `${ORDER}/charges`,
          body: { name: "Handling", amount: 80, chargeType: "OTHER", ledgerAccountId: 10 },
        },
      ])
    );
  });

  it("removes a charge", async () => {
    const page = openVerify({ confirmHost: true, api: (api) => api.delete(`${ORDER}/charges/:id`, { ok: true }) });
    await page.user.click(await screen.findByRole("button", { name: "Delete" }));
    expect(page.writes()).toEqual([]);
    await page.user.click(await screen.findByTestId("button-confirm-confirm"));
    expect(await screen.findByText("Charge removed")).toBeInTheDocument();
    expect(page.writes()).toEqual([{ method: "DELETE", path: `${ORDER}/charges/61`, body: undefined }]);
  });

  it("applies production and selling prices", async () => {
    const page = openVerify({
      api: (api) => api.post(`${ORDER}/reprice-production`, { updated: 7 }).post(`${ORDER}/reprice`, { repriced: 3 }),
    });
    await verifyAction(page, "menu-apply-production-prices");
    expect(await screen.findByText("7 bale(s) updated")).toBeInTheDocument();
    await verifyAction(page, "menu-apply-selling-prices");
    expect(await screen.findByText("3 bale(s) updated")).toBeInTheDocument();
    expect(page.writes()).toEqual([
      { method: "POST", path: `${ORDER}/reprice-production`, body: {} },
      { method: "POST", path: `${ORDER}/reprice`, body: {} },
    ]);
  });

  it("applies saved agreed prices to an active loading using the server's stored destination", async () => {
    const loading = orderDetail({ status: "LOADING" });
    const page = openVerify({
      order: loading,
      summary: verification({ order: { ...loading, charges: [] } }),
      api: (api) => api.post(`${ORDER}/apply-proforma-prices`, { repriced: 12, retainedPerKg: 5, unmatched: 3 }),
    });
    await verifyAction(page, "menu-apply-saved-agreed-prices");
    expect(await screen.findByText("Saved agreed prices applied")).toBeInTheDocument();
    expect(page.writes()).toEqual([
      { method: "POST", path: `${ORDER}/apply-proforma-prices`, body: { source: "saved-agreed" } },
    ]);
    expect(screen.getByText(/12 bales updated; 5 per-kg bale\(s\) retained/)).toBeInTheDocument();
  });

  it("applies a proforma's prices, showing per-kg lines at their bale estimate", async () => {
    const page = openVerify({
      api: (api) =>
        api
          .get("/api/factory/customer-proformas", [{ id: 12, name: "PF-12", lineCount: 2 }])
          .get("/api/factory/customer-proformas/12", {
            id: 12,
            name: "PF-12",
            lineCount: 2,
            lines: [
              { articleCode: "A1", pricePerBale: "120" },
              { articleCode: "B2", pricePerBale: "0", pricingMode: "per_kg", pricePerKg: "2.5", weightPerBaleKg: "40" },
            ],
          })
          .post(`${ORDER}/apply-proforma-prices`, { repriced: 1 }),
    });
    await verifyAction(page, "menu-apply-proforma-prices");
    const dialog = await screen.findByRole("dialog", { name: "Apply Proforma Prices" });
    await page.user.click(await within(dialog).findByTestId("select-proforma"));
    await page.user.click(await screen.findByRole("option", { name: "PF-12 (2 lines)" }));
    expect(await within(dialog).findByText(/≈\$100\/bale/)).toBeInTheDocument();
    await page.user.click(within(dialog).getByTestId("button-confirm-proforma"));
    expect(await screen.findByText("1 bale updated")).toBeInTheDocument();
    expect(page.writes()).toEqual([
      { method: "POST", path: `${ORDER}/apply-proforma-prices`, body: { proformaId: 12 } },
    ]);
  });

  it("auto-recovers bales for a submitted loading with none recorded", async () => {
    const page = openVerify({
      summary: EMPTY,
      api: (api) =>
        api.post(`${ORDER}/auto-recover-bales`, {
          message: "ok",
          linked: 12,
          summary: [
            { articleCode: "A1", linked: 10, needed: 10 },
            { articleCode: "B2", linked: 2, needed: 8 },
          ],
        }),
    });
    await page.user.click(await screen.findByTestId("button-recover-bales"));
    await page.user.click(await screen.findByTestId("button-confirm-auto-recover"));
    expect(await screen.findByText("12 bale(s) auto-linked")).toBeInTheDocument();
    expect(screen.getByText("A1: 10/10, B2: 2/8")).toBeInTheDocument();
    expect(page.writes()).toEqual([{ method: "POST", path: `${ORDER}/auto-recover-bales`, body: {} }]);
  });

  it("recovers bales by pasted references, ignoring blank lines", async () => {
    const page = openVerify({
      summary: EMPTY,
      api: (api) => api.post(`${ORDER}/recover-bales`, { message: "ok", linked: 2, notFound: ["R-9"] }),
    });
    await page.user.click(await screen.findByTestId("button-recover-bales"));
    await page.user.click(await screen.findByTestId("tab-manual-recover"));
    const confirm = screen.getByTestId("button-confirm-recover");
    expect(confirm).toBeDisabled();
    await page.user.type(screen.getByTestId("input-recover-bales"), " R-1 {Enter}{Enter}R-2{Enter}R-9");
    expect(confirm).toHaveTextContent("Recover 3 Bale(s)");
    await page.user.click(confirm);
    expect(await screen.findByText("2 bale(s) recovered")).toBeInTheDocument();
    expect(screen.getByText("Not found: R-9")).toBeInTheDocument();
    expect(page.writes()).toEqual([
      { method: "POST", path: `${ORDER}/recover-bales`, body: { baleReferences: ["R-1", "R-2", "R-9"] } },
    ]);
  });

  it("downloads the verified order as PDF and reports a failed Excel export", async () => {
    const page = openVerify({
      api: (api) => api.get(`${ORDER}/loading-status-export`, respond(500, { message: "Export down" })),
    });
    serveFile(page.api, `${ORDER}/export-pdf?noCharges=1`, "%PDF-1.4 verify", "application/pdf");
    await verifyAction(page, "menu-export-pdf-no-charges");
    await waitFor(() => expect(downloads.downloadBlob).toHaveBeenCalledTimes(1));
    expect(downloads.downloadBlob.mock.calls[0][1]).toMatch(/^invoice-88-no-charges_\d{4}-\d{2}-\d{2}\.pdf$/);

    await verifyAction(page, "menu-export-loading-status");
    expect(await screen.findByText("Export down")).toBeInTheDocument();
    expect(downloads.downloadBlob).toHaveBeenCalledTimes(1);
  });
});
