/**
 * Retail ledger panel (under the accounting mapping): the account each cash
 * movement reason posts to, and the Retail inventory opening that brings the
 * ledger in line with the stock sub-ledger — previewed, then applied exactly.
 */
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { respond } from "../pageHarness";
import type { RenderedPage } from "../pageHarness";
import { INVENTORY_RECONCILIATION, openFinancial } from "./retail-dashboard-page";

const REASONS = "/api/retail/financial/cash-reasons";
const PREVIEW = "/api/retail/financial/inventory-opening/preview";
const APPLY = "/api/retail/financial/inventory-opening/apply";

const PLAN = {
  openingDate: "2026-01-01",
  subLedgerValue: "1620.00",
  ledgerBalance: "1500.00",
  amount: "120.00",
  stockRows: 14,
  laterDocuments: 0,
  alreadyApplied: null,
  blockers: [] as string[],
  planHash: "hash-abc",
};

async function previewOpening(page: RenderedPage, date = "2026-01-01") {
  fireEvent.change(await screen.findByLabelText("Opening Date"), { target: { value: date } });
  await page.user.click(screen.getByRole("button", { name: "Preview opening" }));
}

describe("Retail dashboard — ledger panel", () => {
  it("shows each cash movement reason with its account", async () => {
    openFinancial();
    expect(await screen.findByRole("combobox", { name: "Opening float account" })).toHaveTextContent("Cash Drawer");
    expect(screen.getByText("Opening float (cash in)")).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "banking account" })).toHaveTextContent("Equity Bank");
    expect(screen.getByText("banking (cash out)")).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Petty cash account" })).toHaveTextContent(
      "No account (movements refused)"
    );
  });

  it("saves the cash movement accounts as ledger or bank targets", async () => {
    const page = openFinancial({ api: (api) => api.put(REASONS, { ok: true }) });
    await page.user.click(await screen.findByRole("combobox", { name: "Petty cash account" }));
    await page.user.click(await screen.findByRole("option", { name: "Card Clearing" }));
    await page.user.click(screen.getByRole("combobox", { name: "banking account" }));
    await page.user.click(await screen.findByRole("option", { name: "No account (movements refused)" }));
    await page.user.click(screen.getByRole("button", { name: "Save cash movement accounts" }));
    expect(await screen.findByText("Cash movement accounts saved")).toBeInTheDocument();
    expect(page.sent("PUT", REASONS)).toEqual([
      {
        reasons: [
          { reasonCode: "float", ledgerAccountId: 100, bankAccountId: null },
          { reasonCode: "banking", ledgerAccountId: null, bankAccountId: null },
          { reasonCode: "petty", ledgerAccountId: 101, bankAccountId: null },
        ],
      },
    ]);
  });

  it("explains a refused cash movement mapping", async () => {
    const page = openFinancial({ api: (api) => api.put(REASONS, respond(400, { message: "Bank account is closed" })) });
    await screen.findByRole("combobox", { name: "Opening float account" });
    await page.user.click(screen.getByRole("button", { name: "Save cash movement accounts" }));
    expect(await screen.findByText("Could not save cash movement accounts")).toBeInTheDocument();
    expect(screen.getByText("Bank account is closed")).toBeInTheDocument();
  });

  it("compares the inventory ledger with the stock sub-ledger", async () => {
    openFinancial();
    const ledger = await screen.findByText("Ledger");
    expect(ledger.parentElement).toHaveTextContent("Ledger1500.00");
    expect(screen.getByText("Stock sub-ledger").parentElement).toHaveTextContent("Stock sub-ledger1620.00");
    expect(screen.getByText("Difference").parentElement).toHaveTextContent("Difference-120.00");
  });

  it("shows booked and exact sack costs, pending discrepancies and the location ledger", async () => {
    const page = openFinancial({
      api: (api) =>
        api.get("/api/retail/financial/inventory-reconciliation", {
          ...INVENTORY_RECONCILIATION,
          sackValuation: {
            trackedExactValue: "81.004000",
            trackedBookedValue: "81.00",
            projectionResidual: "0.004",
            submittedSacks: 1,
          },
          pendingSackControl: {
            pendingSacks: 1,
            invalidReceipts: 1,
            expected: "200.00",
            ledger: "190.00",
            difference: "10.00",
            reconciled: false,
          },
          locationControl: {
            locations: [
              { locationId: 4, name: "Downtown Store", ordinary: "100.00", tracked: "81.00", value: "181.00" },
            ],
            accounts: [
              {
                accountId: 10,
                name: "Store inventory",
                locations: [4],
                expected: "181.00",
                ledger: "180.00",
                difference: "1.00",
              },
            ],
            unmapped: "5.00",
            reconciled: false,
          },
        }),
    });
    expect(await screen.findByText("Original exact remaining cost: USD 81.004000")).toBeInTheDocument();
    expect(screen.getByText("Booked remaining cost (used in Net Position): USD 81.00")).toBeInTheDocument();
    expect(screen.getByText(/Review required/)).toHaveTextContent("1 receipts");
    await page.user.click(screen.getByText("Inventory by location and ledger account"));
    expect(screen.getByRole("row", { name: "Downtown Store 100.00 81.00 181.00" })).toBeInTheDocument();
    expect(screen.getByText(/Store inventory · Stock/)).toHaveTextContent("Difference 1.00");
    expect(screen.getByText("Stock without a mapped account: USD 5.00")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("previews the opening, then applies exactly the previewed plan", async () => {
    const page = openFinancial({ role: "Owner", api: (api) => api.get(PREVIEW, PLAN).post(APPLY, { voucherId: 88 }) });
    expect(await screen.findByRole("button", { name: "Apply opening" })).toBeDisabled();
    await previewOpening(page);
    expect(
      await screen.findByText(/Stock 1620.00 \(14 rows\) · ledger 1500.00 · opening journal\s+120.00/)
    ).toBeInTheDocument();
    expect(page.api.callsTo("GET", PREVIEW)[0].query.get("openingDate")).toBe("2026-01-01");

    page.api.get("/api/retail/financial/inventory-reconciliation", {
      ...INVENTORY_RECONCILIATION,
      opening: { openingDate: "2026-01-01", voucherId: 88 },
      difference: "0.00",
    });
    await page.user.click(screen.getByRole("button", { name: "Apply opening" }));
    expect(await screen.findByText("Retail inventory opening applied")).toBeInTheDocument();
    expect(page.sent("POST", APPLY)).toEqual([{ openingDate: "2026-01-01", planHash: "hash-abc", confirm: true }]);
    expect(await screen.findByText("Opening applied on 2026-01-01.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Preview opening" })).toBeNull();
  });

  it("keeps a blocked opening from being applied", async () => {
    const page = openFinancial({
      role: "Owner",
      api: (api) => api.get(PREVIEW, { ...PLAN, blockers: ["Sales exist after the opening date", "Negative stock"] }),
    });
    await previewOpening(page);
    expect(await screen.findByText("Sales exist after the opening date, Negative stock")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Apply opening" })).toBeDisabled();
    expect(page.writes()).toEqual([]);
  });

  it("reports a failed preview and a failed apply", async () => {
    let previews = 0;
    const page = openFinancial({
      role: "Owner",
      api: (api) =>
        api
          .get(PREVIEW, () => (++previews === 1 ? respond(400, { message: "Date is in a closed period" }) : PLAN))
          .post(APPLY, respond(409, { message: "Plan changed, preview again" })),
    });
    await previewOpening(page);
    expect(await screen.findByText("Could not preview the opening")).toBeInTheDocument();
    await previewOpening(page);
    await screen.findByText(/opening journal/);
    await page.user.click(screen.getByRole("button", { name: "Apply opening" }));
    expect(await screen.findByText("Could not apply the opening")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText("Plan changed, preview again")).toBeInTheDocument());
  });

  it("shows a View Only user the ledger comparison without opening or remapping controls", async () => {
    const page = openFinancial({ role: "View Only" });
    expect(await screen.findByRole("combobox", { name: "Opening float account" })).toBeDisabled();
    expect((await screen.findByText("Stock sub-ledger")).parentElement).toHaveTextContent("1620.00");
    expect(screen.queryByRole("button", { name: "Preview opening" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Apply opening" })).toBeNull();
    expect(page.api.callsTo("GET", PREVIEW)).toHaveLength(0);
    expect(page.writes()).toEqual([]);
  });
});
