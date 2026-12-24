/** Multi-currency accounting: recorded rates, what a cash account is worth, and differences on settled invoices. */
import { describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import MonetaryFxAccounting from "@/pages/monetary-fx/MonetaryFxAccounting";
import type {
  Rate,
  RateMatrix,
  Realized,
  RealizedList,
  Valuation,
} from "@/pages/monetary-fx/monetaryFxAccountingTypes";
import { captureDownloads, EXCEL_APPEARANCE } from "../downloads";
import { choose } from "../pageControls";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";

const FX = "/api/accounting/monetary-fx";
const rate: Rate = {
  currency: "ZMW",
  baseCurrency: "USD",
  effectiveDate: "2026-03-01",
  rateBasePerUnit: "0.04",
  rateUnitPerBase: "25",
  source: "UNIT_PER_USD",
  rateId: 1,
};
const rates: RateMatrix = {
  asOfDate: "2026-06-15",
  baseCurrency: "USD",
  rates: [
    { currency: "ZMW", rate },
    { currency: "EUR", rate: null },
  ],
};
const valuation: Valuation = {
  accountName: "Main safe",
  accountKind: "ledger",
  asOfDate: "2026-06-15",
  accountId: 4,
  buckets: [
    {
      currency: "ZMW",
      nativeBalance: "2500.00",
      historicalUsdBasis: "110.00",
      rate,
      translatedUsd: "100.00",
      unrealizedDifferenceUsd: "-10.00",
      verified: true,
      issues: [],
      journalTreatment: "x",
    },
    {
      currency: "EUR",
      nativeBalance: "10.00",
      historicalUsdBasis: "11.00",
      rate: null,
      translatedUsd: null,
      unrealizedDifferenceUsd: null,
      verified: false,
      issues: ["No EUR rate"],
      journalTreatment: "x",
    },
  ],
  totals: {
    historicalUsd: "121.00",
    translatedUsd: null,
    unrealizedDifferenceUsd: null,
    unresolvedCurrencies: ["EUR"],
    posting: "x",
  },
};
const match = (over: Partial<Realized>): Realized => ({
  matchId: 51,
  domain: "customer",
  partyId: 9,
  nativeCurrency: "ZMW",
  nativeMatchedAmount: "2500.00",
  chargeVoucher: "SV-1",
  settlementVoucher: "RV-1",
  chargeHistoricalUsd: "110.00",
  settlementHistoricalUsd: "100.00",
  realizedGainUsd: "-10.00",
  status: "ready",
  postable: true,
  issue: null,
  recognitionVoucherId: null,
  ...over,
});
const realized: RealizedList = {
  items: [
    match({}),
    match({ matchId: 52, status: "recognized", postable: false, recognitionVoucherId: 77 }),
    match({ matchId: 53, status: "blocked", postable: false, issue: "Invoice has no recorded USD" }),
  ],
  asOfDate: "2026-06-15",
  limitedToMostRecent: 200,
  recognitionStatusAsOf: false,
  asOfLimitations: "Recognition status is the current one",
};

async function openFx(options: RenderPageOptions = {}) {
  const page = renderPage(<MonetaryFxAccounting />, {
    route: "/accounting/monetary-fx",
    ...options,
    api: (api) => {
      api.get("/api/accounting/cash-bank/accounts", [
        { accountKind: "ledger", accountId: 4, name: "Main safe" },
        { accountKind: "bank", accountId: 4, name: "Zanaco" },
      ]);
      api.get(`${FX}/rates`, rates);
      api.get(`${FX}/cash-bank`, valuation);
      api.get(`${FX}/realized`, realized);
      api.get("/api/excel-export/appearance", EXCEL_APPEARANCE);
      options.api?.(api);
    },
  });
  await screen.findByRole("heading", { name: "Multi-Currency Accounting" });
  return page;
}

describe("rates and valuation", () => {
  it("shows a missing rate as missing", async () => {
    await openFx();
    expect(await screen.findByRole("row", { name: /^ZMW 0.04/ })).toHaveTextContent("UNIT_PER_USD");
    expect(screen.getByRole("row", { name: /^EUR/ })).toHaveTextContent(/MissingMissing.*No recorded rate/);
  });

  it("values the chosen account, withholding totals it cannot prove", async () => {
    const page = await openFx();
    expect(page.api.callsTo("GET", `${FX}/cash-bank`)).toEqual([]);
    await choose(page, screen.getByRole("combobox", { name: "Cash or bank account" }), "Main safe (ledger)");
    expect(await screen.findByText(/^Total withheld until/)).toHaveTextContent("EUR");
    const [call] = page.api.callsTo("GET", `${FX}/cash-bank`);
    expect(call.query.toString()).toBe("accountKind=ledger&accountId=4");
    expect(screen.getByRole("row", { name: /^ZMW 2500/ })).toHaveTextContent("effective 2026-03-01");
    expect(screen.getByRole("row", { name: /No EUR rate/ })).toHaveTextContent("UnavailableUnavailable");
    expect(screen.getByText("Unrealized USD difference").parentElement).toHaveTextContent("Unavailable");
    fireEvent.change(screen.getByLabelText("As-of date"), { target: { value: "2026-03-31" } });
    await waitFor(() =>
      expect(page.api.callsTo("GET", `${FX}/cash-bank`).at(-1)?.query.get("asOfDate")).toBe("2026-03-31")
    );
    expect(page.api.callsTo("GET", `${FX}/rates`).at(-1)?.query.get("asOfDate")).toBe("2026-03-31");
    await choose(page, screen.getByRole("combobox", { name: "Cash or bank account" }), /^Select bank/);
    await waitFor(() => expect(screen.queryByText(/^Total withheld until/)).toBeNull());
  });

  it("says why each part cannot be read, and reads them again", async () => {
    const page = await openFx({
      api: (api) => {
        api.get("/api/accounting/cash-bank/accounts", respond(403, { message: "No access to accounts" }));
        api.get(`${FX}/rates`, respond(500, {}));
        api.get(`${FX}/realized`, respond(403, { message: "No access to matches" }));
      },
    });
    expect(await screen.findByText("No access to accounts")).toBeInTheDocument();
    expect(await screen.findByText("Cannot load FX accounting report")).toBeInTheDocument();
    expect(await screen.findByText("No access to matches")).toBeInTheDocument();
    page.api.get(`${FX}/rates`, rates);
    page.api.get(`${FX}/realized`, realized);
    await page.user.click(screen.getByRole("button", { name: "Refresh FX analysis" }));
    expect(await screen.findByText("UNIT_PER_USD")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText("No access to matches")).toBeNull());
    // No account is chosen, so there is nothing to value and nothing to complain about.
    expect(screen.queryByText(/valuation URL/)).toBeNull();
  });

  it("says why an account cannot be valued", async () => {
    const page = await openFx({
      api: (api) => api.get(`${FX}/cash-bank`, respond(409, { message: "Account is closed" })),
    });
    await choose(page, screen.getByRole("combobox", { name: "Cash or bank account" }), "Zanaco (bank)");
    expect(await screen.findByText("Account is closed")).toBeInTheDocument();
  });
});

describe("differences on settled invoices", () => {
  it.each([
    ["/accounting/monetary-fx", "/voucher-detail/77"],
    ["/factory/accounting/monetary-fx", "/factory/voucher-detail/77"],
    ["/properties/accounting/monetary-fx", "/properties/voucher-detail/77"],
  ])("lists them at %s with their journal, and posts nothing while posting is locked", async (route, href) => {
    const page = await openFx({ route });
    const ready = within(await screen.findByRole("row", { name: /^#51/ }));
    expect(ready.getByRole("button", { name: "Recognize FX" })).toBeDisabled();
    expect(screen.getByRole("link", { name: "Journal #77" })).toHaveAttribute("href", href);
    expect(screen.getByRole("row", { name: /^#53/ })).toHaveTextContent("blockedInvoice has no recorded USD");
    expect(page.writes()).toEqual([]);
  });

  it("asks for one kind of party, one party and one date", async () => {
    const page = await openFx();
    await choose(page, screen.getByRole("combobox", { name: "Area" }), "ERP suppliers");
    await page.user.type(screen.getByRole("textbox", { name: "Party ID (optional)" }), "9");
    fireEvent.change(screen.getByLabelText("As-of date"), { target: { value: "2026-03-31" } });
    await waitFor(() =>
      expect(page.api.callsTo("GET", `${FX}/realized`).at(-1)?.query.toString()).toBe(
        "domain=supplier&partyId=9&asOfDate=2026-03-31"
      )
    );
    expect(await screen.findByText("Recognition status is the current one")).toBeInTheDocument();
    expect(screen.getByText(/^Historical as-of views are read-only/)).toBeInTheDocument();
    await choose(page, screen.getByRole("combobox", { name: "Area" }), "All matched parties");
    await waitFor(() =>
      expect(page.api.callsTo("GET", `${FX}/realized`).at(-1)?.query.toString()).toBe("partyId=9&asOfDate=2026-03-31")
    );
  });

  it("exports rates, the valued account and the differences", async () => {
    const downloads = captureDownloads();
    const page = await openFx();
    await choose(page, screen.getByRole("combobox", { name: "Cash or bank account" }), "Main safe (ledger)");
    await screen.findByText(/^Total withheld until/);
    await page.user.click(screen.getByTestId("button-export-monetary-fx"));
    await page.user.click(await screen.findByRole("menuitem", { name: /Excel/ }));
    await waitFor(() => expect(downloads.names()).toEqual([expect.stringMatching(/^multi-currency-accounting/)]), {
      timeout: 15000,
    });
    const { read } = await import("@/lib/excelHelper");
    const book = await read(await downloads.files[0].blob.arrayBuffer(), { type: "array" });
    expect(book.SheetNames).toEqual(["Exchange rates", "Cash and bank valuation", "Realized FX"]);
    downloads.restore();
  }, 25000);
});
