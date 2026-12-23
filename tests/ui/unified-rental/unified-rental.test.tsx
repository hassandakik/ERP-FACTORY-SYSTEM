/** Rental accounting: reading a contract's account and attributing a posted expense to it. */
import { describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import UnifiedRentalAccounting from "@/pages/unified-rental/UnifiedRentalAccounting";
import type { Contracts, Detail } from "@/pages/unified-rental/useUnifiedRentalAccountingStateTypes";
import { captureDownloads, EXCEL_APPEARANCE } from "../downloads";
import { answer, choose, fill } from "../pageControls";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";

const ROOT = "/api/accounting/rentals";
type Period = Detail["periods"][number];

const contract: Contracts["contracts"][number] = {
  id: 12,
  unitId: 3,
  unitNumber: "A3",
  unitType: "SHOP",
  locationGroup: "Mall",
  tenantName: "Amina",
  status: "ACTIVE",
  currency: "USD",
  monthlyRent: "500.00",
  startDate: "2026-01-01",
  endDate: null,
  internal: false,
  perspective: "LANDLORD",
  linkedCompanyId: null,
};

const period = (month: number, over: Partial<Period> = {}): Period => ({
  ledgerRowId: month,
  year: 2026,
  month,
  dueDate: `2026-0${month}-05`,
  expected: "500.00",
  paid: "0.00",
  outstanding: "500.00",
  overpayment: "0.00",
  scheduled: "0.00",
  accrualVoucherId: null,
  accrualStale: false,
  usedPrepaidAccount: false,
  usedAdvanceAccount: false,
  cachedPaid: null,
  cacheDifference: null,
  status: "UNPAID",
  postedPaymentIds: [],
  ...over,
});

const detail: Detail = {
  module: "PROPERTIES",
  perspective: "LANDLORD",
  asOfDate: "2026-03-31",
  contract,
  totals: {
    expectedDue: "1500.00",
    postedAgainstDue: "500.00",
    outstanding: "1000.00",
    advanceFuturePeriods: "0.00",
    scheduledNotPosted: "250.00",
    maintenanceExpensesBaseUsd: "125.00",
    depositPledgeNative: "900.00",
    depositBalanceEvidenceUsd: "901.00",
  },
  periods: [
    period(1, { accrualVoucherId: 71, usedAdvanceAccount: true, cacheDifference: "5.00", status: "PAID" }),
    period(2, { accrualStale: true }),
    period(3),
  ],
  payments: [
    {
      id: 1,
      date: "2026-01-04",
      period: "2026-01",
      status: "POSTED",
      amount: "500.00",
      currency: "USD",
      historicalRate: "1",
      voucherId: 81,
      voucherNumber: null,
      groupId: null,
      isGuaranteeActivity: true,
      ledgerRowId: 1,
    },
  ],
  guarantee: {
    contractPledgeNative: "900.00",
    statementFlag: true,
    statedPostedNative: null,
    ledgerEvidenceUsd: "901.00",
    vouchers: [{ voucherId: 91, voucherNumber: "RV-91", date: "2026-01-01", accountCode: "DEP", signedUsd: "901.00" }],
  },
  expenses: [
    {
      id: 5,
      voucherId: 61,
      voucherNumber: "PV-61",
      category: "property_tax",
      amountUsd: "125.00",
      note: "2026 tax",
      sourceStatus: "active",
    },
    {
      id: 6,
      voucherId: 62,
      voucherNumber: null,
      category: "repairs",
      amountUsd: "10.00",
      note: null,
      sourceStatus: "reversed",
    },
  ],
  warnings: ["One payment has no voucher"],
  limitations: { fx: "Rates are those recorded" },
};

async function openRental(options: RenderPageOptions = {}) {
  const page = renderPage(<UnifiedRentalAccounting />, {
    route: "/properties/accounting/rentals",
    confirmHost: true,
    ...options,
    api: (api) => {
      api.get(`${ROOT}/contracts`, {
        module: "PROPERTIES",
        perspective: "MIXED_BY_CONTRACT",
        contracts: [contract, { ...contract, id: 13, unitNumber: "B1", perspective: undefined }],
        limitedTo: 500,
      });
      api.get(`${ROOT}/contracts/12`, detail);
      api.get(`${ROOT}/contracts/13`, {
        ...detail,
        perspective: "TENANT",
        contract: { ...contract, id: 13, unitNumber: "B1", endDate: "2026-12-31" },
      });
      api.get("/api/excel-export/appearance", EXCEL_APPEARANCE);
      options.api?.(api);
    },
  });
  await screen.findByRole("heading", { name: "Unified Rental Accounting" });
  return page;
}
async function openContract(options: RenderPageOptions = {}) {
  const page = await openRental(options);
  await choose(page, screen.getByRole("combobox", { name: "Unit / tenant" }), /^#12/);
  await screen.findByText(/^Mall\/A3/);
  return page;
}
const attribute = () => screen.getByRole("button", { name: "Attribute existing expense" });

describe("a contract's account", () => {
  it("shows what is due, how it was accrued, and where it was posted", async () => {
    const page = await openContract();
    expect(screen.getByText("Rent receivable").parentElement).toHaveTextContent("1000.00");
    expect(screen.getByRole("alert")).toHaveTextContent("One payment has no voucher");
    const january = screen.getByTestId("row-rental-period-2026-1");
    expect(january).toHaveTextContent("Advance/prepaid recognition");
    expect(january).toHaveTextContent("Cached paid differs by 5.00");
    expect(within(january).getByRole("link", { name: "Voucher #71" })).toHaveAttribute(
      "href",
      "/properties/voucher-detail/71"
    );
    expect(screen.getByTestId("row-rental-period-2026-2")).toHaveTextContent("Stale accrual link");
    await page.user.click(screen.getByRole("button", { name: "View payments and historical rates" }));
    expect(screen.getByText("Deposit activity, not rent")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "#81" })).toHaveAttribute("href", "/properties/voucher-detail/81");
    expect(screen.getByText("Source voucher reversed — excluded from current expense total")).toBeInTheDocument();
    await choose(page, screen.getByRole("combobox", { name: "Unit / tenant" }), /^#13/);
    expect(await screen.findByText("Rent payable")).toBeInTheDocument();
    expect(screen.getByText(/2026-01-01 to 2026-12-31/)).toBeInTheDocument();
  });

  it.each([
    ["/factory/accounting/rentals", "FACTORY", "/factory/voucher-detail/91"],
    ["/accounting/rentals", "ERP", "/voucher-detail/91"],
  ])("reads the contracts of the module at %s and links within it", async (route, module, href) => {
    const page = await openContract({ route });
    expect(page.api.callsTo("GET", `${ROOT}/contracts`)[0].query.get("module")).toBe(module);
    expect(page.api.callsTo("GET", `${ROOT}/contracts/12`)[0].query.get("module")).toBe(module);
    expect(screen.getByRole("link", { name: "RV-91" })).toHaveAttribute("href", href);
  });

  it("looks back to a date, when nothing can be attributed", async () => {
    const page = await openContract();
    fireEvent.change(screen.getByLabelText("As-of date"), { target: { value: "2026-02-01" } });
    await waitFor(() =>
      expect(page.api.callsTo("GET", `${ROOT}/contracts/12`).at(-1)?.query.get("asOfDate")).toBe("2026-02-01")
    );
    expect(await screen.findByText(/^Historical as-of views are read-only/)).toBeInTheDocument();
    await fill(screen.getByRole("textbox", { name: "Posted voucher ID" }), "61");
    await fill(screen.getByRole("textbox", { name: "Allocated USD base amount" }), "10");
    expect(attribute()).toBeDisabled();
    for (const button of screen.getAllByRole("button", { name: "Remove link" })) expect(button).toBeDisabled();
  });

  it("says why nothing is shown, and reads again", async () => {
    const page = await openRental({
      api: (api) => {
        api.get(`${ROOT}/contracts`, respond(403, { message: "Rental accounting is not enabled" }));
      },
    });
    expect(await screen.findByText("Rental accounting is not enabled")).toBeInTheDocument();
    page.api.get(`${ROOT}/contracts`, { contracts: [contract] });
    page.api.get(`${ROOT}/contracts/12`, respond(500, {}));
    await page.user.click(screen.getByRole("button", { name: "Refresh rental accounts" }));
    await waitFor(() => expect(screen.queryByText("Rental accounting is not enabled")).toBeNull());
    expect(page.api.callsTo("GET", `${ROOT}/contracts/0`)).toEqual([]);
    await choose(page, screen.getByRole("combobox", { name: "Unit / tenant" }), /^#12/);
    expect(await screen.findByRole("alert")).toHaveTextContent("Rental accounting unavailable");
  });

  it("exports the months with their evidence, and the payments when they are shown", async () => {
    const downloads = captureDownloads();
    const page = await openContract();
    await page.user.click(screen.getByRole("button", { name: "View payments and historical rates" }));
    await page.user.click(screen.getByTestId("button-export-rental-accounting"));
    await page.user.click(await screen.findByRole("menuitem", { name: /Excel/ }));
    await waitFor(() => expect(downloads.names()).toEqual([expect.stringMatching(/^rental-accounting.*\.xlsx$/)]), {
      timeout: 15000,
    });
    const { read } = await import("@/lib/excelHelper");
    const book = await read(await downloads.files[0].blob.arrayBuffer(), { type: "array" });
    expect(book.SheetNames).toEqual([
      "Contract months",
      "Payment allocations",
      "Deposit evidence",
      "Property expenses",
    ]);
    downloads.restore();
  }, 25000);
});

describe("attributing an expense", () => {
  it("sends the voucher, the amount and one key per version of the request", async () => {
    const page = await openContract({
      api: (api) =>
        api.post(`${ROOT}/expense-links`, respond(409, { message: "Allocations exceed the voucher's expense" })),
    });
    expect(attribute()).toBeDisabled();
    await fill(screen.getByRole("textbox", { name: "Posted voucher ID" }), "61");
    await fill(screen.getByRole("textbox", { name: "Allocated USD base amount" }), "125.00");
    await choose(page, screen.getByRole("combobox", { name: "Expense category" }), "Property Tax");
    await fill(screen.getByRole("textbox", { name: "Explanation / property work details" }), " 2026 tax ");
    await page.user.click(attribute());
    expect(await screen.findByText("Allocations exceed the voucher's expense")).toBeInTheDocument();
    await page.user.click(attribute());
    await waitFor(() => expect(page.sent("POST", `${ROOT}/expense-links`)).toHaveLength(2));
    await fill(screen.getByRole("textbox", { name: "Allocated USD base amount" }), "100.00");
    page.api.post(`${ROOT}/expense-links`, respond(201, { id: 7 }));
    await waitFor(() => expect(attribute()).toBeEnabled());
    await page.user.click(attribute());
    expect(await screen.findByText("Voucher and its ledger amounts remain unchanged")).toBeInTheDocument();
    const sent = page.api.callsTo("POST", `${ROOT}/expense-links`).map(({ body }) => body);
    expect(sent.at(-1)).toEqual({
      module: "PROPERTIES",
      contractId: 12,
      voucherId: 61,
      category: "property_tax",
      amountUsd: "100.00",
      clientRequestKey: expect.stringMatching(/^[0-9a-f-]{36}$/),
      note: "2026 tax",
    });
    const keys = sent.map((body) =>
      typeof body === "object" && body && "clientRequestKey" in body ? body.clientRequestKey : null
    );
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
    expect(screen.getByRole("textbox", { name: "Posted voucher ID" })).toHaveValue("");
  });

  it("removes a link only after confirmation", async () => {
    const page = await openContract({
      api: (api) => api.post(`${ROOT}/expense-links/6/void`, respond(409, { message: "Already removed" })),
    });
    const [first, second] = screen.getAllByRole("button", { name: "Remove link" });
    await page.user.click(first);
    await answer(page, "Cancel");
    expect(page.writes()).toEqual([]);
    await page.user.click(first);
    await answer(page, "Remove link");
    expect(await screen.findByText("Original financial voucher preserved")).toBeInTheDocument();
    expect(page.sent("POST", `${ROOT}/expense-links/5/void`)).toEqual([
      { reason: "Remove rental expense allocation #5" },
    ]);
    await page.user.click(second);
    await answer(page, "Remove link");
    expect(await screen.findByText("Already removed")).toBeInTheDocument();
  });
});
