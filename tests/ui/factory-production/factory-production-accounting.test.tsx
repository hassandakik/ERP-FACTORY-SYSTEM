/** The read-only Factory production accounting trace: stock cost, control accounts, invoices, containers and export. */
import { screen, waitFor, within } from "@testing-library/react";
import { renderPage, respond } from "../pageHarness";
import type { FakeHandler } from "../fakeApi";
import { choose, fill } from "../pageControls";
import { captureDownloads, EXCEL_APPEARANCE } from "../downloads";
import { sheetText } from "../workbookSheet";
import FactoryProductionAccounting from "@/pages/factory-production/FactoryProductionAccounting";
import type { Audit, Container, Invoice } from "@/pages/factory-production/FactoryProductionStockCostCard";

const ENDPOINT = "/api/accounting/factory-production/audit";

const invoice = (orderId: number, over: Partial<Invoice>): Invoice => ({
  orderId,
  invoiceNumber: `INV-${orderId}`,
  containerNumber: null,
  status: "FINALIZED",
  invoiceDate: "2026-12-01",
  grandTotal: "500.00",
  customerId: 3,
  postedVoucherId: null,
  postedVoucherDate: null,
  expectedReceivableNative: "480.00",
  postedReceivableNative: null,
  postedReceivableUsd: null,
  costOfBalesUsd: "300.00",
  postedCogsUsd: null,
  postedFinishedGoodsCreditUsd: null,
  bales: 12,
  issues: [],
  severity: "clear",
  ...over,
});
const container = (id: number, over: Partial<Container>): Container => ({
  id,
  number: `CONT-${id}`,
  status: "RECEIVED",
  currency: "EUR",
  rateConfirmed: true,
  receiptCount: 1,
  receiptKg: "20000",
  receiptsUsd: "9000.00",
  rawReceivedKg: "19900",
  rawUsedKg: "0",
  rawRemainingUsd: "8900.00",
  originalReceivedKg: null,
  declaredKg: null,
  firstReceiptDate: null,
  lastReceiptDate: null,
  issues: [],
  severity: "clear",
  ...over,
});

const REPORT: Audit = {
  companyId: 1,
  asOfDate: "2026-12-06",
  reportCurrency: "USD",
  postingReady: false,
  cutover: null,
  supplierPartner: false,
  valuation: {
    basis: "CURRENT_COSTING",
    asOfDate: "2026-12-06",
    rawUsd: "100.00",
    wipUsd: "50.00",
    finishedUsd: "25.00",
    totalUsd: "175.00",
    goodsInTransitUsd: "9.00",
    reservedForOpenOrders: { bales: 2, cost: "8.00" },
    soldNotInvoiced: { bales: 1, cost: "4.00" },
    unvalued: [{ source: "bale", id: 4, reason: "no cost" }],
    ledger: {
      RAW_MATERIALS: { amount: "101.00", difference: "1.00" },
      GOODS_OTW: { amount: "9.00", difference: null },
    },
    journal: { number: "FSJ-9", id: 91, date: "2026-12-06" },
  },
  invoices: [
    invoice(1, { postedVoucherId: 71 }),
    invoice(2, {
      severity: "critical",
      issues: ["Posted twice"],
      status: "DRAFT",
      invoiceNumber: null,
      containerNumber: "C-2",
    }),
  ],
  containers: [
    container(5, {}),
    container(6, {
      severity: "review",
      rateConfirmed: false,
      receiptsUsd: null,
      rawRemainingUsd: null,
      issues: ["No rate"],
    }),
  ],
  summary: {
    containers: 2,
    invoices: 2,
    unfinalized: 1,
    missingFinalizedInvoices: 1,
    prematureCustomerPostings: 0,
    unverifiedContainerCosts: 1,
    unvaluedStock: 1,
    critical: 1,
    review: 1,
    truncated: true,
  },
  warnings: ["One container has no confirmed rate"],
  policy: {
    draftAndVerifiedOrders: "Drafts are not posted",
    invoiceDate: "a",
    freight: "b",
    costValuation: "c",
    productionVariance: "d",
    factoryReceipts: "e",
    transfers: "f",
    cutover: "g",
    historical: "h",
  },
};

const open = (reply: FakeHandler = REPORT, route = "/factory/accounting/production") =>
  renderPage(<FactoryProductionAccounting />, { route, api: (api) => api.get(ENDPOINT, reply) });

describe("Factory production accounting", () => {
  it("shows stock cost, control accounts and each order's posting", async () => {
    const page = open();
    expect((await screen.findByText("Total Factory stock")).parentElement).toHaveTextContent("175.00");
    expect(screen.getByRole("row", { name: /RAW MATERIALS/ })).toHaveTextContent("RAW MATERIALS101.001.00");
    expect(screen.getByRole("row", { name: /GOODS OTW/ })).toHaveTextContent("Not comparable");
    expect(screen.getByRole("link", { name: "FSJ-9" })).toHaveAttribute("href", "/factory/voucher-detail/91");
    expect(screen.getByRole("link", { name: "#71" })).toHaveAttribute("href", "/factory/voucher-detail/71");
    const draft = screen.getByRole("row", { name: /#2/ });
    expect(draft).toHaveTextContent("No GL invoice");
    expect(draft).toHaveTextContent("Critical reviewPosted twice");
    expect(draft).not.toHaveTextContent("Invoice net");
    expect(screen.getByText(/Only the latest 200 containers and orders/)).toBeInTheDocument();
    expect(screen.getByText("Drafts are not posted")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("narrows the invoices and containers to what needs review", async () => {
    const page = open();
    await screen.findByText("Total Factory stock");
    await choose(page, screen.getByRole("combobox", { name: "Review status" }), "Critical review");
    await waitFor(() => expect(screen.queryByRole("row", { name: /#1/ })).toBeNull());
    expect(screen.getByRole("row", { name: /#2/ })).toBeInTheDocument();
    await choose(page, screen.getByRole("combobox", { name: "Source" }), "Supplier containers and receipts");
    expect(await screen.findByText("No containers match these filters.")).toBeInTheDocument();
    await choose(page, screen.getByRole("combobox", { name: "Review status" }), "Needs review");
    expect(await screen.findByRole("row", { name: /CONT-6/ })).toHaveTextContent("Unconfirmed");
    expect(screen.queryByRole("row", { name: /CONT-5/ })).toBeNull();
  });

  it("asks for another date and says when its cost is not historical", async () => {
    const page = open(
      ({ query }) =>
        query.get("asOfDate")
          ? {
              ...REPORT,
              valuation: {
                ...REPORT.valuation,
                basis: "CURRENT_COSTING_NOT_HISTORICAL",
                journal: { number: "FSJ-1", id: null, date: null },
              },
            }
          : REPORT,
      "/accounting/factory-production"
    );
    expect(await screen.findByRole("link", { name: "FSJ-9" })).toHaveAttribute("href", "/voucher-detail/91");
    fill(screen.getByLabelText("As-of source date"), "2026-11-30");
    expect(await screen.findByText(/Historical raw, mixed, and bale costs are not replayable/)).toBeInTheDocument();
    expect(screen.getByText(/FSJ-1 \(not posted\)/)).toBeInTheDocument();
    expect(page.api.callsTo("GET", ENDPOINT).at(-1)?.query.get("asOfDate")).toBe("2026-11-30");
  });

  it("shows a refused load and reads again on Refresh", async () => {
    let calls = 0;
    const page = open(() => (calls++ === 0 ? respond(403, { message: "Factory reports are not shared" }) : REPORT));
    expect(await screen.findByRole("alert")).toHaveTextContent("Factory reports are not shared");
    await page.user.click(screen.getByRole("button", { name: "Refresh accounting audit" }));
    expect(await screen.findByText("Total Factory stock")).toBeInTheDocument();
  });

  it("exports the control accounts with the list on screen", async () => {
    const downloads = captureDownloads();
    try {
      const page = open(() => REPORT);
      page.api.get("/api/excel-export/appearance", EXCEL_APPEARANCE);
      await screen.findByText("Total Factory stock");
      await page.user.click(screen.getByTestId("button-export-factory-production-accounting"));
      const items = await screen.findByRole("menu");
      await page.user.click(within(items).getByRole("menuitem", { name: /Excel/ }));
      await waitFor(() => expect(downloads.files).toHaveLength(1));
      const orders = await sheetText(downloads.files[0].blob, "Customer order invoices");
      expect(orders.join("\n")).toContain("INV-1");
      expect(orders.join("\n")).toContain("Posted twice");
    } finally {
      downloads.restore();
    }
  });
});
