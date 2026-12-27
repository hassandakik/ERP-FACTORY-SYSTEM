import express, { type Request, type RequestHandler } from "express";
import { PDFParse } from "pdf-parse";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { registerInvoiceLoadingReportRoutes } from "../server/routes/factory/invoice-loading/invoice-reports";
import { registerInvoiceLoadingSessionReportRoutes } from "../server/routes/factory/invoice-loading/session-reports";
import type { LoadingSummary } from "../server/routes/factory/invoice-loading/reportHtml";

const { buildLoadingSummary, select } = vi.hoisted(() => ({
  buildLoadingSummary: vi.fn(),
  select: vi.fn(),
}));

vi.mock("../server/auth", () => {
  const requireAuth: RequestHandler = (req, _res, next) => {
    req.session = { factoryCompanyId: 8 } as Request["session"];
    next();
  };
  return { requireAuth };
});
vi.mock("../server/db", () => ({ db: { select } }));
vi.mock(import("../server/services/factory/invoice-loading/invoiceLoadingRecords"), async (original) => ({
  ...(await original()),
  buildLoadingSummary,
}));

const multilingualProduct = "Café – Προϊόν – товар – 货品";
const arabicCustomer = "شركة النور";

const session = {
  id: 19,
  invoiceId: 44,
  status: "COMPLETED",
  truckNo: "TRUCK-22",
  driverName: "Jean Martin",
  notes: "Checked the seal · 货品 · شركة النور",
  startedAt: new Date("2026-08-27T14:00:00Z"),
  completedAt: new Date("2026-08-27T15:00:00Z"),
  cancelledAt: null,
  createdByName: null,
  totalBales: 2,
};
const invoice = {
  id: 44,
  companyId: 8,
  customerId: 2,
  invoiceNumber: "INV-44",
  orderDate: "2026-08-27",
  status: "CONFIRMED",
  totalQtyBales: 3,
  grandTotal: "12345.67",
  containerNumber: "CON-19",
  destination: "Tema",
  customerName: arabicCustomer,
  customerCode: "FB-02",
};
const invoiceBales = [
  { baleId: 1, baleReference: "BALE-LOADED-A", weightKg: "0.100", loaded: true },
  { baleId: 2, baleReference: "BALE-LOADED-B", weightKg: "0.200", loaded: true },
  { baleId: 3, baleReference: "BALE-PENDING", weightKg: "0.400", loaded: false },
].map((bale) => ({
  ...bale,
  articleCode: "ART-85",
  productName: multilingualProduct,
  priceUsed: "9876.54",
  loadedSessionId: bale.loaded ? session.id : null,
  loadedAt: bale.loaded ? session.startedAt : null,
}));
const summary: LoadingSummary = {
  invoice,
  lines: [
    {
      lineId: 1,
      articleCode: "ART-85",
      productName: multilingualProduct,
      invoiceQty: 3,
      invoiceWeight: 0.7,
      alreadyLoaded: 2,
      currentSessionLoaded: 2,
      remaining: 1,
      pricePerBale: "7654.32",
    },
  ],
  totals: { invoiceBales: 3, alreadyLoaded: 2, remaining: 1 },
  sessions: [session],
  invoiceBales,
  currentSessionId: null,
  currentSessionBales: [],
};

const app = express();
registerInvoiceLoadingReportRoutes(app);
registerInvoiceLoadingSessionReportRoutes(app);

const fullRoute = "/api/factory/invoices/44/loading-report/export/pdf";
const sessionRoute = "/api/factory/invoice-loading-sessions/19/export/pdf";

async function getPdf(path: string) {
  const res = await request(app)
    .get(path)
    .set("Accept", "application/pdf")
    .buffer(true)
    .parse((response, callback) => {
      const chunks: Buffer[] = [];
      response.on("data", (chunk: Buffer) => chunks.push(chunk));
      response.on("end", () => callback(null, Buffer.concat(chunks)));
    });
  expect(res.status).toBe(200);
  expect(res.headers["content-type"]).toBe("application/pdf");
  expect(res.headers["content-disposition"]).toMatch(/^attachment;.*\.pdf/);
  expect(res.headers.vary).toContain("Accept");
  const body: Buffer = res.body;
  expect(body.subarray(0, 5).toString()).toBe("%PDF-");
  const parser = new PDFParse({ data: body });
  try {
    // PDF cell wrapping may insert spaces or line breaks within a value.
    return (await parser.getText()).text.replace(/\s+/gu, " ");
  } finally {
    await parser.destroy();
  }
}

function selectSessionReport(notes = session.notes) {
  select
    .mockReturnValueOnce({ from: () => ({ where: async () => [{ ...session, notes }] }) })
    .mockReturnValueOnce({
      from: () => ({
        where: () => ({
          orderBy: async () =>
            invoiceBales.filter((bale) => bale.loaded).map((bale) => ({ ...bale, scannedAt: session.startedAt })),
        }),
      }),
    })
    .mockReturnValueOnce({ from: () => ({ leftJoin: () => ({ where: async () => [invoice] }) }) });
}

beforeEach(() => {
  buildLoadingSummary.mockReset().mockResolvedValue(summary);
  select.mockReset();
});

describe("Factory invoice loading PDF download", () => {
  it("returns the current full report's fields and weight precision without invoice prices", async () => {
    const text = await getPdf(fullRoute);
    expect(buildLoadingSummary).toHaveBeenCalledExactlyOnceWith(44, 8);
    for (const value of [
      "INVOICE LOADING REPORT",
      "INV-44",
      arabicCustomer,
      "CONFIRMED",
      "SUMMARY BY ARTICLE",
      "LOADING SESSIONS (1)",
      "TRUCK-22",
      "LOADED BALES (2)",
      "REMAINING BALES TO LOAD (1)",
      "ART-85",
      multilingualProduct,
      "67%",
      "BALE-LOADED-A",
      "BALE-LOADED-B",
      "BALE-PENDING",
      "0.300",
      "0.400",
    ]) {
      expect(text).toContain(value);
    }
    expect(text).not.toMatch(/12345\.67|9876\.54|7654\.32|Price/);
  });

  it("returns the selected session's scanned bales and the invoice's remaining bales", async () => {
    selectSessionReport();
    const text = await getPdf(sessionRoute);
    expect(buildLoadingSummary).toHaveBeenCalledExactlyOnceWith(44, 8, 19);
    for (const value of [
      "LOADING SESSION #19",
      "TRUCK-22",
      "Jean Martin",
      "Checked the seal · 货品 · شركة النور",
      arabicCustomer,
      multilingualProduct,
      "SCANNED BALES (2)",
      "BALE-LOADED-A",
      "BALE-LOADED-B",
      "Scanned At",
      "0.300",
      "REMAINING BALES TO LOAD (1)",
      "BALE-PENDING",
      "0.400",
    ]) {
      expect(text).toContain(value);
    }
    expect(text).not.toMatch(/12345\.67|9876\.54|7654\.32|Price/);
  });

  it.each([
    { direction: "RTL paragraph", notes: "شركة (النور) - 123 - الشحن" },
    { direction: "RTL isolate", notes: "Loading [\u2067شركة (النور) - 123 - الشحن\u2069]" },
  ])("keeps paired brackets around the Arabic name in an $direction", async ({ notes }) => {
    selectSessionReport(notes);

    const text = await getPdf(sessionRoute);
    expect(text).toMatch(/\(\s*النور\s*\)/u);
    expect(text).toContain("123");
    expect(text).toContain("شركة");
    expect(text).toContain("الشحن");
  });

  it("keeps the final row and exact total when the remaining bales span pages", async () => {
    const remainingBales = Array.from({ length: 120 }, (_, i) => ({
      ...invoiceBales[2],
      baleId: i + 1,
      baleReference: `REMAINING-${String(i + 1).padStart(3, "0")}`,
      weightKg: "0.125",
    }));
    buildLoadingSummary.mockResolvedValueOnce({
      ...summary,
      totals: { invoiceBales: 120, alreadyLoaded: 0, remaining: 120 },
      invoiceBales: remainingBales,
    });

    const text = await getPdf(fullRoute);
    expect(text).toContain("REMAINING-001");
    expect(text).toContain("REMAINING-120");
    expect(text).toContain("15.000 kg · 120 bales");
  });

  it("reports an unsupported glyph without serving a corrupted PDF", async () => {
    const unsupported = "Unsupported character 𞤀";
    buildLoadingSummary.mockResolvedValue({ ...summary, invoice: { ...invoice, customerName: unsupported } });

    const pdf = await request(app).get(fullRoute).set("Accept", "application/pdf");
    expect(pdf.status).toBe(500);
    expect(pdf.headers["content-disposition"]).toBeUndefined();
    expect(pdf.body.message).toContain("contains text that the PDF fonts cannot render");

    const html = await request(app).get(fullRoute).set("Accept", "text/html");
    expect(html.status).toBe(200);
    expect(html.text).toContain(unsupported);
  });

  it("retains the printable HTML and the company-scoped 404 response", async () => {
    const html = await request(app).get(fullRoute).set("Accept", "text/html");
    expect(html.status).toBe(200);
    expect(html.headers["content-type"]).toContain("text/html");
    expect(html.text).toContain("BALE-PENDING");
    expect(html.text).toContain("0.300");

    buildLoadingSummary.mockResolvedValueOnce(null);
    const missing = await request(app).get(fullRoute).set("Accept", "application/pdf");
    expect(missing.status).toBe(404);
    expect(missing.body).toEqual({ message: "Invoice not found" });
  });
});
