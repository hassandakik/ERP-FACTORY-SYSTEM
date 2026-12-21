/**
 * FX agent wallet: the native EUR statement beside the USD ledger. Checks the
 * EUR totals and running balance, deleting EUR payments one voucher at a time,
 * reversing a USD→EUR conversion with a reason, and the exports.
 */
import { defined } from "@shared/defined";
import React from "react";
import { screen, waitFor, within } from "@testing-library/react";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";
import { FxAgentEurStatement } from "@/pages/accounts/FxAgentEurStatement";

const table = () => within(screen.getByTestId("fx-agent-eur-scroll-region"));
const URL = "/api/factory/fx-agent-wallets/4/statement";
const op = (
  id: number,
  kind: string,
  eurIn: string,
  eurOut: string,
  balance: string,
  voucherId: number | null,
  over = {},
) => ({
  id,
  date: `2026-11-0${id}`,
  kind,
  description: `${kind} ${id}`,
  detail: `detail ${id}`,
  eurIn,
  eurOut,
  balance,
  rateUsdPerEur: "1.08",
  voucherId,
  ...over,
});
const STATEMENT = {
  accountName: "Agent Karim",
  activatedOn: "2026-10-01",
  fromDate: "2026-11-01",
  toDate: "2026-11-30",
  openingEur: "200",
  totalEurIn: "1000",
  totalEurOut: "650",
  closingEur: "550",
  rows: [
    // A plain conversion: since fb8191ed a conversion funded from a Payment voucher cannot be reversed here.
    op(1, "USD_TO_EUR", "1000", "0", "1200", null),
    op(2, "EUR_SETTLEMENT", "0", "400", "800", 62),
    op(3, "EUR_SETTLEMENT", "0", "250", "550", 63),
  ],
};
const PERIOD = { fromDate: "2026-11-01", toDate: "2026-11-30", preset: "custom" as const };

function open(api?: RenderPageOptions["api"], options: { role?: string; hideBalances?: boolean } = {}) {
  return renderPage(<FxAgentEurStatement walletId={4} periodFilter={PERIOD} hideBalances={!!options.hideBalances} />, {
    role: options.role ?? "Admin",
    appMode: "factory",
    api: (a) => {
      a.get(URL, STATEMENT);
      api?.(a);
    },
  });
}

describe("FX agent EUR statement", () => {
  it("shows the EUR totals and each operation's running balance for the period", async () => {
    const page = open();
    const summary = await screen.findByTestId("fx-agent-eur-summary");
    expect(summary).toHaveTextContent("Transactions3");
    expect(summary).toHaveTextContent("EUR DebitEUR 1,000.00");
    expect(summary).toHaveTextContent("EUR CreditEUR 650.00");
    expect(summary).toHaveTextContent("EUR ClosingEUR 550.00");
    expect(screen.getByTestId("fx-agent-eur-operation-2")).toHaveTextContent("Payment");
    expect(screen.getByTestId("fx-agent-eur-operation-2")).toHaveTextContent("EUR 800.00");
    expect(screen.getByTestId("fx-agent-eur-operation-1")).toHaveTextContent("Conversion");
    const request = page.api.callsTo("GET", URL)[0].query;
    expect(request.get("startDate")).toBe("2026-11-01");
    expect(request.get("endDate")).toBe("2026-11-30");
    expect(request.has("showDeleted")).toBe(false);
  });

  it("filters the complete EUR period without changing totals, running balances, exports or hidden selection scope", async () => {
    const page = open((a) => a.delete("/api/vouchers/:id", { ok: true }));
    await screen.findByTestId("fx-agent-eur-operation-2");
    expect(screen.getByTestId("fx-agent-eur-mobile-particulars")).toBeInTheDocument();
    await page.user.click(table().getByRole("checkbox", { name: "Select EUR payment 3" }));

    await page.user.click(screen.getByTestId("fx-agent-eur-desktop-particulars"));
    const filter = await screen.findByRole("dialog", { name: "Particulars column filter" });
    await page.user.click(within(filter).getByRole("button", { name: "Deselect all" }));
    await page.user.click(within(filter).getByRole("checkbox", { name: "EUR_SETTLEMENT 2" }));
    await page.user.click(within(filter).getByRole("button", { name: "Apply" }));

    expect(screen.getByText(/Showing 1 of 3 operations/)).toBeInTheDocument();
    expect(screen.getByTestId("fx-agent-eur-summary")).toHaveTextContent("Transactions3");
    expect(screen.getByTestId("fx-agent-eur-summary")).toHaveTextContent("EUR ClosingEUR 550.00");
    expect(screen.getByTestId("fx-agent-eur-operation-2")).toHaveTextContent("EUR 800.00");
    expect(screen.queryByTestId("fx-agent-eur-operation-1")).toBeNull();

    await page.user.click(table().getByTestId("fx-agent-eur-select-all"));
    await page.user.click(screen.getByTestId("fx-agent-eur-delete-selected"));
    expect(await screen.findByRole("alertdialog")).toHaveTextContent("Delete 1 EUR payment(s)?");

    const opened = vi.spyOn(window, "open").mockReturnValue(null);
    await page.user.keyboard("{Escape}");
    await page.user.click(screen.getByTestId("fx-agent-export-eur-excel"));
    expect(opened).toHaveBeenCalledWith(`${URL}.xlsx?startDate=2026-11-01&endDate=2026-11-30`, "_blank");
    opened.mockRestore();
  });

  it("masks amounts for users barred from balances", async () => {
    open(undefined, { hideBalances: true });
    expect(await screen.findByTestId("fx-agent-eur-operation-2")).toHaveTextContent("Payment");
    expect(screen.queryByText(/EUR 800/)).toBeNull();
    expect(screen.queryByTestId("fx-agent-eur-summary")).toBeNull();
  });

  it("shows the server's load error", async () => {
    open((a) => a.get(URL, respond(409, { message: "Wallet not activated" })));
    expect(await screen.findByRole("alert")).toHaveTextContent("Wallet not activated");
  });

  it("deletes the selected EUR payments one voucher at a time", async () => {
    const page = open((a) => a.delete("/api/vouchers/:id", { ok: true }));
    await page.user.click(
      (await screen.findByTestId("fx-agent-eur-scroll-region"),
      table().getByRole("checkbox", { name: "Select EUR payment 2" })),
    );
    await page.user.click(table().getByRole("checkbox", { name: "Select EUR payment 3" }));
    expect(table().queryByRole("checkbox", { name: "Select EUR payment 1" })).toBeNull();
    await page.user.click(screen.getByTestId("fx-agent-eur-delete-selected"));
    const confirm = await screen.findByRole("alertdialog");
    expect(confirm).toHaveTextContent("Delete 2 EUR payment(s)?");
    await page.user.click(within(confirm).getByTestId("fx-agent-eur-confirm-delete"));
    await waitFor(() =>
      expect(page.api.callsTo("DELETE", "/api/vouchers/:id").map((c) => c.path)).toEqual([
        "/api/vouchers/62",
        "/api/vouchers/63",
      ]),
    );
    expect(await screen.findByText("2 EUR payment(s) deleted")).toBeInTheDocument();
  });

  it("stops and reports how many payments were deleted when one fails", async () => {
    const page = open((a) =>
      a.delete("/api/vouchers/:id", ({ params }: { params: { id: string } }) =>
        params.id === "63" ? respond(409, { message: "Period locked" }) : { ok: true },
      ),
    );
    await page.user.click(
      (await screen.findByTestId("fx-agent-eur-scroll-region"),
      table().getByRole("checkbox", { name: "Select EUR payment 2" })),
    );
    await page.user.click(table().getByRole("checkbox", { name: "Select EUR payment 3" }));
    await page.user.click(screen.getByTestId("fx-agent-eur-delete-selected"));
    await page.user.click(await screen.findByTestId("fx-agent-eur-confirm-delete"));
    expect(await screen.findByText("EUR payment deletion failed")).toBeInTheDocument();
    expect(screen.getByText(/1 of 2 payment\(s\) deleted\./)).toBeInTheDocument();
  });

  it("reverses a conversion after confirmation without typing", async () => {
    const page = open((a) => a.post("/api/factory/fx-agent-wallets/4/reverse-conversion", { ok: true }));
    await page.user.click(await screen.findByTestId("fx-agent-eur-reverse-1"));
    const dialog = await screen.findByRole("dialog", { name: "Reverse EUR conversion" });
    const confirm = within(dialog).getByTestId("fx-agent-eur-confirm-reverse");
    expect(confirm).toBeEnabled();
    expect(within(dialog).queryByTestId("fx-agent-eur-reverse-reason")).toBeNull();
    await page.user.click(confirm);
    await waitFor(() =>
      expect(page.sent("POST", "/api/factory/fx-agent-wallets/4/reverse-conversion")).toHaveLength(1),
    );
    const sent = page.sent("POST", "/api/factory/fx-agent-wallets/4/reverse-conversion")[0] as Record<string, unknown>;
    expect(sent).toMatchObject({ conversionId: 1, reason: "Reverse EUR conversion #1" });
    expect(String(sent.requestKey)).toMatch(/^eur-ledger-reverse-1-\d+$/);
    expect(await screen.findByText("EUR conversion reversed")).toBeInTheDocument();
  });

  it("asks the server for deleted operations on request", async () => {
    const page = open();
    await screen.findByTestId("fx-agent-eur-operation-2");
    await page.user.click(screen.getByTestId("fx-agent-eur-show-deleted"));
    await waitFor(() =>
      expect(
        defined(page.api.callsTo("GET", URL).at(-1), "page.api.callsTo('GET', URL).at(-1)").query.get("showDeleted"),
      ).toBe("true"),
    );
  });

  it("exports the EUR statement as PDF and Excel", async () => {
    const opened = vi.spyOn(window, "open").mockReturnValue(null);
    const page = open((a) => a.get(`${URL}.pdf`, "%PDF"));
    await page.user.click(await screen.findByTestId("fx-agent-export-eur-pdf"));
    await waitFor(() => expect(page.api.callsTo("GET", `${URL}.pdf`)).toHaveLength(1));
    await page.user.click(screen.getByTestId("fx-agent-export-eur-excel"));
    expect(opened).toHaveBeenCalledWith(`${URL}.xlsx?startDate=2026-11-01&endDate=2026-11-30`, "_blank");
    opened.mockRestore();
  });

  it("offers no delete or reverse to a view-only user", async () => {
    open(undefined, { role: "View Only" });
    await screen.findByTestId("fx-agent-eur-operation-2");
    expect(screen.queryByRole("checkbox", { name: /Select EUR payment/ })).toBeNull();
    expect(screen.queryByTestId("fx-agent-eur-reverse-1")).toBeNull();
    expect(screen.queryByRole("button", { name: "Reverse conversion" })).toBeNull();
  });
});
