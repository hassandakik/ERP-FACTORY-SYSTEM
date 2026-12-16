/**
 * Retail accounting mapping and financial reconciliation panel (shown on the
 * Retail dashboard): the ledger each payment and posting goes to, the exact
 * mapping saved per scope, and the sales whose payments or postings disagree.
 */
import { defined } from "@shared/defined";
import { screen, waitFor, within } from "@testing-library/react";
import { respond } from "../pageHarness";
import type { RenderedPage } from "../pageHarness";
import { RECONCILIATION, SETTINGS, openFinancial } from "./retail-dashboard-page";

const SETTINGS_URL = "/api/retail/financial/settings";

async function pick(page: RenderedPage, label: string, option: string) {
  await page.user.click(screen.getByRole("combobox", { name: label }));
  await page.user.click(await screen.findByRole("option", { name: option }));
}

describe("Retail dashboard — accounting mapping", () => {
  it("shows the account each payment type and posting uses", async () => {
    openFinancial();
    const cash = await screen.findByRole("combobox", { name: "Cash" });
    expect(cash).toHaveTextContent("Cash Drawer");
    expect(screen.getByRole("combobox", { name: "Card clearing" })).toHaveTextContent("Card Clearing");
    expect(screen.getByRole("combobox", { name: "Retail sales revenue" })).toHaveTextContent("Retail Sales");
    expect(screen.getByRole("combobox", { name: "Bank account (optional)" })).toHaveTextContent(
      "Use bank clearing ledger"
    );
  });

  it("saves the company default mapping with the changed accounts", async () => {
    const page = openFinancial({ api: (api) => api.put(SETTINGS_URL, SETTINGS) });
    await screen.findByRole("combobox", { name: "Cash" });
    await pick(page, "Cash", "Card Clearing");
    await pick(page, "Bank account (optional)", "Equity Bank");
    await page.user.click(screen.getByRole("button", { name: "Save mapping" }));
    expect(await screen.findByText("Retail accounting settings saved")).toBeInTheDocument();
    expect(page.sent("PUT", SETTINGS_URL)).toEqual([
      { ...SETTINGS, cashLedgerAccountId: 101, bankAccountId: 7, locationId: null },
    ]);
  });

  it("loads and saves the mapping of one store", async () => {
    const page = openFinancial({
      api: (api) => api.put(SETTINGS_URL, respond(409, { message: "Ledger is archived" })),
    });
    await screen.findByRole("combobox", { name: "Cash" });
    await page.user.click(screen.getByRole("combobox", { name: "Scope" }));
    await page.user.click(await screen.findByRole("option", { name: "Downtown Store" }));
    await waitFor(() => expect(page.api.callsTo("GET", SETTINGS_URL).at(-1)?.query.get("locationId")).toBe("4"));
    expect(page.api.callsTo("GET", "/api/retail/financial/reconciliation").at(-1)?.query.get("locationId")).toBe("4");
    await pick(page, "Bank account (optional)", "Equity Bank");
    await pick(page, "Bank account (optional)", "Use bank clearing ledger");
    await page.user.click(screen.getByRole("button", { name: "Save mapping" }));
    expect(await screen.findByText("Could not save Retail accounting")).toBeInTheDocument();
    expect(screen.getByText("Ledger is archived")).toBeInTheDocument();
    expect(page.sent("PUT", SETTINGS_URL)).toEqual([{ ...SETTINGS, locationId: 4 }]);
  });

  it("lists the sales whose payments or postings do not reconcile", async () => {
    openFinancial();
    const checked = await screen.findByText("Sales checked");
    expect(checked.parentElement).toHaveTextContent("Sales checked3");
    expect(screen.getByText("Payment mismatches").parentElement).toHaveTextContent("Payment mismatches1");
    expect(screen.getByText("Missing accounting").parentElement).toHaveTextContent("Missing accounting1");
    expect(screen.getByText(/Sale #501/)).toBeInTheDocument();
    expect(screen.getByText("Sale 120.00 · Paid 100.00 · Refunds 0.00 · payment mismatch")).toBeInTheDocument();
    expect(screen.getByText("Sale 45.50 · Paid 45.50 · Refunds 5.25 · accounting missing")).toBeInTheDocument();
    expect(screen.queryByText(/Sale #503/)).toBeNull();
  });

  it("confirms when every sale reconciles", async () => {
    openFinancial({
      api: (api) =>
        api.get("/api/retail/financial/reconciliation", {
          rows: [RECONCILIATION.rows[2]],
          summary: { sales: 1, paymentMismatches: 0, missingAccounting: 0 },
        }),
    });
    expect(await screen.findByText("Retail sales, payments and accounting are reconciled.")).toBeInTheDocument();
  });

  it("waits for the mapping and reconciliation to load", async () => {
    openFinancial({
      api: (api) =>
        api
          .get(SETTINGS_URL, () => new Promise(() => undefined))
          .get("/api/retail/financial/reconciliation", () => new Promise(() => undefined)),
    });
    expect(await screen.findByText("Loading accounting mapping…")).toBeInTheDocument();
    expect(screen.getByText("Loading reconciliation…")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save mapping" })).toBeDisabled();
  });

  it("shows a View Only user the mapping without letting them change it", async () => {
    const page = openFinancial({ role: "View Only" });
    const cash = await screen.findByRole("combobox", { name: "Cash" });
    expect(cash).toBeDisabled();
    expect(screen.getByRole("combobox", { name: "Bank account (optional)" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Save mapping" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Save cash movement accounts" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Apply opening" })).toBeNull();
    expect(
      within(
        defined(
          defined(
            screen.getByText("Retail accounting mapping").parentElement,
            "...il accounting mapping').parentElement"
          ).parentElement,
          "...apping').parentElement!.parentElement"
        )
      ).getAllByRole("combobox").length
    ).toBe(13);
    expect(page.writes()).toEqual([]);
  });
});
