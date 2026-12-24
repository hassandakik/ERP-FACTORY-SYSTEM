/** Statements that show more than the posted ledger: original freight (Properties) and the Golden Coast Fresh Start. */
import { screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import Accounts from "@/pages/accounts/AccountsLegacy";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";
import { account, accountsApi, entry, statement } from "./accountsFixtures";

function open(row: ReturnType<typeof account>, options: RenderPageOptions) {
  const link = `/accounts?accountId=${row.accountId}&accountType=${row.type}`;
  window.history.replaceState(null, "", link);
  return renderPage(<Accounts />, {
    route: link,
    ...options,
    api: (a) => {
      accountsApi(a, [row]);
      a.get("/api/accounts/:id/whatsapp-rule", null);
      options.api?.(a);
    },
  });
}
beforeEach(() => sessionStorage.clear());

describe("original freight statement", () => {
  const FREIGHT = account("ledger", 51, "Sea Freight", 40, "Dr");
  const original = {
    accountId: 51,
    companyId: 1,
    originalName: "Freight (Main Co)",
    effectiveDate: "2026-01-01",
    displayOnly: true,
    opening: "-100",
    closing: "40",
    rows: [
      {
        id: 1,
        date: "2025-12-01",
        number: "JV-1",
        type: "Journal",
        description: "Old invoice",
        narration: null,
        debit: "0",
        credit: "10",
        origin: "original",
        balance: "-110",
      },
      {
        id: 2,
        date: "2026-02-01",
        number: "PV-2",
        type: "Payment",
        description: "Paid",
        narration: "Paid by bank",
        debit: "150",
        credit: "0",
        origin: "properties",
        balance: "40",
      },
    ],
  };
  const openFreight = (answer: unknown, options: RenderPageOptions = {}) =>
    open(FREIGHT, {
      role: "Developer",
      appMode: "properties",
      company: { companyType: "properties" },
      ...options,
      api: (a) =>
        a.get("/api/accounts/:type/:id/transactions", ({ query }) =>
          query.get("freightHistory") ? answer : statement([entry(5, "40", "0", "JV-5", "Journal", "2026-11-02")], 0)
        ),
    });
  const show = "View original freight statement";

  it("joins the original company's movements with this one's", async () => {
    const page = openFreight(original);
    await page.user.click(await screen.findByRole("button", { name: show }));
    expect(await screen.findByText(/Freight \(Main Co\)/)).toHaveTextContent("Opening $100.00 Cr · Closing $40.00 Dr");
    expect(screen.getByText("JV-1 · Journal").closest("tr")).toHaveTextContent("OriginalJV-1 · JournalOld invoice");
    const paid = screen.getByText("PV-2 · Payment").closest("tr");
    expect(paid).toHaveTextContent("PropertiesPV-2 · PaymentPaid by bank$150.00$0.00$40.00 Dr");
    await page.user.click(screen.getByRole("button", { name: "Hide original freight statement" }));
    expect(screen.queryByText("PV-2 · Payment")).toBeNull();
  });

  it.each([
    ["there is none", null, "No verified freight handover for this account."],
    ["it cannot be read", respond(400, { message: "x" }), /could not be reconciled/],
    ["it belongs to another company", { ...original, companyId: 2 }, /could not be reconciled/],
  ])("says so when %s", async (_reason, answer, message) => {
    const page = openFreight(answer);
    await page.user.click(await screen.findByRole("button", { name: show }));
    expect(await screen.findByText(message)).toBeInTheDocument();
  });

  it("is offered to developers only", async () => {
    openFreight(original, { role: "Admin" });
    expect(await screen.findByTestId("row-voucher-5")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: show })).toBeNull();
  });
});

describe("Golden Coast Fresh Start", () => {
  const CAPITAL = account("ledger", 71, "Fresh Start", 500, "Cr", { subType: "gc_partner_capital" });
  const openCapital = (equity: unknown) =>
    open(CAPITAL, {
      role: "Admin",
      company: { companyType: "supplier_partner" },
      api: (a) => {
        a.get(
          "/api/accounts/:type/:id/transactions",
          statement([entry(8, "0", "50", "JV-8", "Journal", "2026-11-02")], 0)
        );
        a.get("/api/stats/net-profit", { equity });
      },
    });

  it("closes on the amount Net Position shows for it", async () => {
    openCapital({ accounts: [{ id: 71, name: "Fresh Start", value: 720, balanceSide: "Cr" }] });
    await waitFor(() => expect(screen.getByTestId("row-voucher-8")).toHaveTextContent("—$ 50$ 720Cr"));
    expect(screen.getByTestId("row-opening-balance")).toHaveTextContent("$ 670Cr");
  });

  it("uses the residual when Net Position lists no account for it", async () => {
    openCapital({ freshStartResidual: -90 });
    await waitFor(() => expect(screen.getByTestId("row-voucher-8")).toHaveTextContent("$ 90Dr"));
  });

  it("keeps the ledger's own balance when Net Position has no figure", async () => {
    openCapital({ accounts: [{ id: 3, name: "Other", value: 1 }] });
    const row = await screen.findByTestId("row-voucher-8");
    expect(row).toHaveTextContent("$ 50$ 50Cr");
    expect(within(row).queryByText("$ 90")).toBeNull();
  });
});
