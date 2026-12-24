/** Original supplier history: a developer's read-only archive on a properties supplier. */
import { screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { captureDownloads } from "../downloads";
import { respond, type RenderPageOptions } from "../pageHarness";
import { openSuppliers, openZed } from "./suppliersPage";

const PATH = "/api/intercompany-container-trading/supplier-history";
const line = (entryId: number, fields: object = {}) => ({
  entryId,
  companyName: null,
  companyId: 4,
  voucherNumber: `OLD-${entryId}`,
  voucherType: "Payment",
  bookedDate: "2025-01-01",
  narration: null,
  description: "Wire",
  debit: "10.00",
  credit: null,
  transactionCurrency: "EUR",
  transactionDebit: "9.00",
  transactionCredit: null,
  countsInHistoricalBalance: true,
  deleted: false,
  optional: false,
  ...fields,
});
const archive = {
  propertiesCompanyId: 1,
  targetSupplierId: 1,
  displayOnly: true,
  countsInCurrentLedger: false,
  histories: [
    {
      historyDigest: "abc123",
      history: {
        sourceSupplierId: 40,
        sourceCompanyId: 4,
        targetSupplierId: 1,
        cutoverDate: "2025-12-31",
        opening: "0.00",
        originalClosing: "10.00",
        originalSupplier: { name: "Old Zed", code: "OZ" },
        rows: [
          line(1),
          line(2, { deleted: true, narration: "Voided", companyName: "Fourth Co" }),
          line(3, { optional: true }),
          line(4, { countsInHistoricalBalance: false }),
        ],
        purchaseOrders: [
          { poId: 8, poNumber: "PO-8", companyId: 4, containerNumber: null, containerStatus: null },
          { poId: 9, poNumber: "PO-9", companyId: 4, containerNumber: "TCLU9", containerStatus: "Offloaded" },
        ],
      },
    },
  ],
  continuityHold: null,
  continuity: null,
};
const continuity = {
  asOf: "2026-12-23",
  opening: "0.00",
  combinedClosing: "150.00",
  liveTargetClosing: "150.00",
  difference: "0.00",
  bridgeRows: [{ sourceSupplierId: 40, voucherId: 5, signedAmount: "10.00" }],
  rows: Array.from({ length: 101 }, (_, index) => ({
    entryId: index + 1,
    origin: index === 0 ? "original-history" : "properties",
    companyId: index === 0 ? 4 : 1,
    bookedDate: "2025-02-02",
    voucherNumber: `V-${index + 1}`,
    description: "Fallback text",
    narration: index === 0 ? "First line" : null,
    debitUsd: "0.00",
    creditUsd: "1.00",
    runningBalance: `${index + 1}.00`,
  })),
};

async function openArchive(reply: RenderPageOptions["api"]) {
  const page = openSuppliers({ role: "Developer", company: { companyType: "properties" }, api: reply });
  const dialog = await openZed(page);
  await page.user.click(within(dialog).getByRole("button", { name: "Original supplier history" }));
  return page;
}

let downloads: ReturnType<typeof captureDownloads>;
beforeEach(() => (downloads = captureDownloads()));
afterEach(() => downloads.restore());

describe("the archive", () => {
  it("lists the original lines and orders with what each one counts for", async () => {
    const page = await openArchive((api) => api.get(PATH, archive));
    expect(await screen.findByText(/OZ — Old Zed · Original company #4 · 2025-12-31/)).toBeInTheDocument();
    const row = (voucher: string) => screen.getByText(voucher).closest("tr");
    expect(row("OLD-1")).toHaveTextContent(/Wire.*EUR 9\.00 \/ —.*Original posted line/);
    expect(row("OLD-2")).toHaveTextContent(/Fourth Co.*Voided.*Deleted/);
    expect(row("OLD-3")).toHaveTextContent("Optional");
    expect(row("OLD-4")).toHaveTextContent("Reference only");
    expect(row("PO-8")).toHaveTextContent(/— *—/);
    expect(row("PO-9")).toHaveTextContent(/TCLU9.*Offloaded/);
    await page.user.click(screen.getByRole("button", { name: "Hide original supplier history" }));
    expect(screen.queryByText("OLD-1")).toBeNull();
  });

  it("pages the combined statement and downloads all of it", async () => {
    const page = await openArchive((api) => api.get(PATH, { ...archive, histories: [], continuity }));
    const table = await screen.findByRole("region", { name: "Combined supplier statement" });
    expect(within(table).getByText("V-1").closest("tr")).toHaveTextContent(/Original #4.*First line/);
    expect(within(table).getByText("V-2").closest("tr")).toHaveTextContent(/Properties #1.*Fallback text/);
    expect(within(table).queryByText("V-101")).toBeNull();
    await page.user.click(screen.getByRole("button", { name: "Next" }));
    expect(within(table).getByText("V-101")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
    await page.user.click(screen.getByRole("button", { name: "Previous" }));
    expect(within(table).getByText("V-1")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Download reconciled statement" }));
    expect(downloads.names()[0]).toMatch(/^supplier-continuity-1-\d{4}-\d\d-\d\d\.json$/);
    expect(await downloads.json(downloads.names()[0])).toEqual(continuity);
  });

  it("explains a held statement and an empty archive", async () => {
    await openArchive((api) => api.get(PATH, { ...archive, histories: [], continuityHold: "Unmatched bridge" }));
    expect(await screen.findByText(/Combined statement held: Unmatched bridge/)).toBeInTheDocument();
    expect(screen.getByText("No committed supplier centralization history.")).toBeInTheDocument();
  });

  it("never shows another supplier's archive, and loads the right one on retry", async () => {
    let target = 2;
    const page = await openArchive((api) => api.get(PATH, () => ({ ...archive, targetSupplierId: target })));
    expect(await screen.findByText("Archive scope mismatch")).toBeInTheDocument();
    expect(screen.queryByText("OLD-1")).toBeNull();
    target = 1;
    await page.user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("OLD-1")).toBeInTheDocument();
  });

  it("says when the archive cannot be read", async () => {
    await openArchive((api) => api.get(PATH, respond(403, { message: "no" })));
    expect(await screen.findByText("Historical supplier archive is unavailable")).toBeInTheDocument();
  });

  it("is not offered to anyone but a developer", async () => {
    const dialog = await openZed(openSuppliers({ role: "Admin", company: { companyType: "properties" } }));
    expect(within(dialog).queryByRole("button", { name: "Original supplier history" })).toBeNull();
  });
});
