/** A unit's statement, its former tenants and its documents. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { FormerRentalStatement } from "@shared/formerRentalStatement";
import { captureDownloads, workbookBytes } from "../downloads";
import { answer, fill } from "../pageControls";
import { respond } from "../pageHarness";
import { ERP, PROPERTIES, contract, month, openRentals, openUnit, payment, unit } from "./rentalPage";

let downloads: ReturnType<typeof captureDownloads>;
beforeEach(() => {
  downloads = captureDownloads();
});
afterEach(() => {
  downloads.restore();
  vi.restoreAllMocks();
});

/** A window that keeps what the page writes into it, as a printed statement does. */
function capturePrint() {
  const frame = document.createElement("iframe");
  document.body.append(frame);
  const target = frame.contentWindow;
  if (!target) throw new Error("no print window");
  const print = vi.spyOn(target, "print").mockImplementation(() => undefined);
  vi.spyOn(window, "open").mockReturnValue(target);
  return { print, body: () => target.document.body, done: () => frame.remove() };
}

const LEDGER = [
  month(11, 1, { effectivePaidAmount: 200, allPostedPaid: 200, accrualVoucherId: 90 }),
  month(12, 2, { effectivePaidAmount: 0, allPostedPaid: 0, accrualVoucherId: 91, notes: "Promised <Friday>" }),
  month(13, 3, { isDue: false, expectedAsOf: 0, allPostedPaid: 50, status: "SCHEDULED" }),
];

describe("the statement", () => {
  it("lists each month, prints the same figures and exports the workbook", async () => {
    const frame = capturePrint();
    const { page } = openRentals({
      units: [unit(1, "A1", { contract: contract(1, { statementNote: "Keep <keys>" }) })],
      detail: {
        ledger: LEDGER,
        postedPayments: [payment(1, { notes: "Cash" })],
        scheduledPayments: [payment(2, { paymentDate: "2999-01-05", forMonth: 3, amount: "50.00" })],
        guaranteePayments: [payment(3, { amount: "600.00", notes: "Guarantee" })],
      },
      api: (api) => api.get(`${PROPERTIES}/units/1/statement/export`, respond(500, { message: "Export is down" })),
    });
    const dialog = await openUnit(page, "A1", "Statement");
    const cells = (id: string) =>
      within(dialog.getByTestId(id))
        .getAllByRole("cell")
        .map((cell) => cell.textContent);
    expect(cells("row-ledger-2026-1").slice(1, 4)).toEqual(["$200", "$200", "$0"]);
    expect(cells("row-ledger-2026-2").slice(1, 5)).toEqual(["$200", "$0", "$200", "Promised <Friday>"]);
    expect(cells("row-ledger-2026-3").slice(1, 4)).toEqual(["—", "$50", "$50 CR"]);
    expect(dialog.getByText("Scheduled Payments (1)")).toBeInTheDocument();
    expect(dialog.getByText("Guarantee / Deposit Activity (1)")).toBeInTheDocument();

    await page.user.click(dialog.getByRole("button", { name: /Print/ }));
    await waitFor(() => expect(frame.print).toHaveBeenCalledTimes(1));
    expect(frame.body()).toHaveTextContent("Rental Statement");
    expect(frame.body()).toHaveTextContent("Promised <Friday>");
    expect(frame.body()).toHaveTextContent("Keep <keys>");
    const totals = Array.from(frame.body().querySelectorAll("tr.total td")).map((cell) => cell.textContent);
    expect(totals).toEqual(["TOTALS", "$400", "$250", "$150", ""]);
    frame.done();

    await page.user.click(dialog.getByRole("button", { name: /Excel/ }));
    expect(await screen.findByText("Export failed")).toBeInTheDocument();
    page.api.get(`${PROPERTIES}/units/1/statement/export`, workbookBytes());
    await page.user.click(dialog.getByRole("button", { name: /Excel/ }));
    await waitFor(() => expect(downloads.files).toHaveLength(1));
    expect(downloads.names()[0]).toMatch(/rental.statement.Tenant.1.*\.xlsx$/i);
  });

  it("says when the browser blocked the print window", async () => {
    vi.spyOn(window, "open").mockReturnValue(null);
    const { page } = openRentals({ detail: { ledger: LEDGER } });
    const dialog = await openUnit(page, "A1", "Statement");
    await page.user.click(dialog.getByRole("button", { name: /Print/ }));
    expect(await screen.findByText("Pop-up blocked")).toBeInTheDocument();
  });

  it("saves the statement note and re-allocates payments", async () => {
    const replies = [respond(500), { ok: true }];
    const { page } = openRentals({
      detail: { ledger: LEDGER },
      api: (api) => {
        api.patch(`${PROPERTIES}/contracts/1/statement-note`, () => replies.shift());
        api.post("/api/properties/repair/reallocate-payments/1", { fixed: 2 });
      },
    });
    const dialog = await openUnit(page, "A1", "Statement");
    const save = dialog.getByRole("button", { name: "Save Note" });
    expect(save).toBeDisabled();
    fill(dialog.getByPlaceholderText(/Add a note that will appear/), "Pays quarterly");
    await page.user.click(save);
    expect(await screen.findByText("Failed to save note")).toBeInTheDocument();
    await page.user.click(save);
    expect(await screen.findByText("Note saved")).toBeInTheDocument();
    expect(page.sent("PATCH", `${PROPERTIES}/contracts/1/statement-note`)[1]).toMatchObject({
      statementNote: "Pays quarterly",
    });
    await page.user.click(dialog.getByRole("button", { name: "Fix Allocation" }));
    expect(await screen.findByText(/2 payment\(s\) reallocated/)).toBeInTheDocument();
    page.api.post("/api/properties/repair/reallocate-payments/1", respond(409, { message: "Nothing to fix" }));
    await page.user.click(dialog.getByRole("button", { name: "Fix Allocation" }));
    expect(await screen.findByText("Nothing to fix")).toBeInTheDocument();
  });

  it("reverses only an unpaid ERP accrual", async () => {
    const replies = [respond(409, { message: "Period is closed" }), { ok: true }];
    const { page } = openRentals({
      module: "ERP",
      detail: { ledger: LEDGER },
      api: (api) => api.delete(`${ERP}/ledger/12/accrual`, () => replies.shift()),
    });
    const dialog = await openUnit(page, "A1", "Statement");
    const reverse = dialog.getAllByRole("button", { name: /Reverse this accrual/ });
    expect(reverse).toHaveLength(1);
    await page.user.click(reverse[0]);
    expect(await screen.findByText("Period is closed")).toBeInTheDocument();
    await page.user.click(reverse[0]);
    expect(await screen.findByText("Accrual reversed")).toBeInTheDocument();
    expect(page.sent("DELETE", `${ERP}/ledger/12/accrual`)).toHaveLength(2);
  });
});

describe("former tenants", () => {
  const ended = contract(5, { unitId: 1, tenantName: "Old Tenant", status: "ENDED", endDate: "2025-12-31" });
  const statement = (fields: Partial<FormerRentalStatement> = {}): FormerRentalStatement => ({
    tenant: {
      companyId: 1,
      contractId: 5,
      unitId: 1,
      tenantName: "Old Tenant",
      unitNumber: "A1",
      locationGroup: "KOLWEZI",
      unitType: "WAREHOUSE",
      currency: "USD",
      startDate: "2025-01-01",
      endDate: "2025-12-31",
    },
    monthlyRent: "150.00",
    guaranteeRequired: "300.00",
    guaranteePostedAmount: "300.00",
    guaranteePostedToStatement: true,
    guaranteeReceipts: null,
    guaranteeRefunds: null,
    guaranteeApplied: null,
    guaranteeNet: null,
    notes: null,
    statementNote: "Left early",
    totalExpected: "300.00",
    totalPaid: "350.00",
    balance: "-50.00",
    allocationMismatch: true,
    ledger: [
      {
        id: 1,
        period: "2025-01",
        dueDate: "2025-01-01",
        expected: "300.00",
        paid: "350.00",
        balance: "-50.00",
        notes: null,
      },
    ],
    payments: [
      {
        id: 1,
        date: "2025-01-03",
        period: "2025-01",
        amount: "350.00",
        currency: "USD",
        status: "POSTED",
        kind: "RENT",
        voucherId: 44,
        notes: null,
      },
    ],
    guaranteeVouchers: [],
    ...fields,
  });

  it("opens an ended contract's statement read-only, after a retry", async () => {
    const replies = [respond(500), statement()];
    const { page } = openRentals({
      units: [unit(1, "A1", { contract: null })],
      detail: { pastContracts: [ended] },
    });
    const dialog = await openUnit(page, "A1", "Former Tenants");
    page.api.get(`${PROPERTIES}/units/1/detail`, () => replies.shift());
    await page.user.click(await dialog.findByRole("button", { name: /Old Tenant.*View statement/ }));
    await page.user.click(await dialog.findByRole("button", { name: "Try again" }));
    expect(await dialog.findByText(/Ended contract #5/)).toBeInTheDocument();
    expect(dialog.getByText(/Stored paid amounts differ from payment evidence/)).toBeInTheDocument();
    expect(dialog.getAllByText("$50 CR").length).toBeGreaterThan(0);
    expect(dialog.queryByRole("button", { name: "Save Note" })).toBeNull();
    const frame = capturePrint();
    await page.user.click(dialog.getByRole("button", { name: /Print/ }));
    expect(frame.body()).toHaveTextContent("Former Tenant — Rental Statement");
    expect(frame.body()).toHaveTextContent("2025-12-31");
    frame.done();
    page.api.get(`${PROPERTIES}/units/1/statement/export`, ({ query }) =>
      workbookBytes(`former ${query.get("formerContractId")}`)
    );
    await page.user.click(dialog.getByRole("button", { name: /Excel/ }));
    await waitFor(() => expect(downloads.files).toHaveLength(1));
    expect(await downloads.files[0].blob.text()).toContain("former 5");
    await page.user.click(dialog.getByRole("button", { name: "Back to Former Tenants" }));
    expect(dialog.getByRole("button", { name: /Old Tenant/ })).toBeInTheDocument();
  });

  it("never shows a statement of another company", async () => {
    const { page } = openRentals({ detail: { pastContracts: [ended] } });
    const dialog = await openUnit(page, "A1", "Former Tenants");
    const other = statement();
    page.api.get(`${PROPERTIES}/units/1/detail`, { ...other, tenant: { ...other.tenant, companyId: 2 } });
    await page.user.click(await dialog.findByRole("button", { name: /Old Tenant/ }));
    expect(await dialog.findByText("Unable to load this historical statement.")).toBeInTheDocument();
  });

  it("says when no contract has ended", async () => {
    const { page } = openRentals();
    const dialog = await openUnit(page, "A1", "Former Tenants");
    expect(dialog.getByText("No ended contracts for this unit.")).toBeInTheDocument();
  });
});

describe("documents", () => {
  const DOCS = `${PROPERTIES}/units/1/documents`;
  const lease = {
    id: 3,
    displayName: "Lease",
    originalName: "lease.pdf",
    fileType: "application/pdf",
    sizeBytes: 5,
    createdAt: "2026-01-01",
  };
  const list = { documents: [lease], canEdit: true, canDelete: true };

  async function openDocuments(options: Parameters<typeof openRentals>[0] = {}) {
    const { page } = openRentals({
      confirmHost: true,
      ...options,
      api: (api) => {
        api.get(DOCS, list);
        options.api?.(api);
      },
    });
    const dialog = await openUnit(page, "A1", "Documents");
    return { page, dialog };
  }

  it("uploads a named document and replaces an existing one", async () => {
    const { page, dialog } = await openDocuments({ api: (api) => api.put(`${DOCS}/3`, { ok: true }) });
    await page.user.click(await dialog.findByRole("button", { name: "Upload file" }));
    const picker = dialog.getByLabelText("Upload file", { selector: "input" });
    fireEvent.change(picker, { target: { files: [new File(["photo"], "front.door.jpg", { type: "image/jpeg" })] } });
    expect(dialog.getByLabelText("Document name")).toHaveValue("front.door");
    fill(dialog.getByLabelText("Document name"), "Front door");
    await page.user.click(dialog.getByRole("button", { name: "Save document" }));
    expect(await screen.findByText("Document uploaded")).toBeInTheDocument();
    expect(page.sent("POST", DOCS)).toHaveLength(1);

    await page.user.click(dialog.getByRole("button", { name: "Replace" }));
    expect(dialog.getByText("Choose a replacement for Lease.")).toBeInTheDocument();
    fireEvent.change(picker, { target: { files: [new File(["new"], "new.pdf", { type: "application/pdf" })] } });
    expect(dialog.getByText("Replacing: Lease")).toBeInTheDocument();
    await page.user.click(dialog.getByRole("button", { name: "Replace file" }));
    expect(await screen.findByText("Document replaced")).toBeInTheDocument();
    expect(page.sent("PUT", `${DOCS}/3`)).toHaveLength(1);
  });

  it("deletes after confirmation and explains a refusal", async () => {
    const replies = [respond(403, { message: "Admins only" }), { ok: true }];
    const { page, dialog } = await openDocuments({ api: (api) => api.delete(`${DOCS}/3`, () => replies.shift()) });
    for (const outcome of ["Admins only", "Document deleted"]) {
      await page.user.click(await dialog.findByRole("button", { name: "Delete" }));
      await answer(page, "Delete");
      expect(await screen.findByText(outcome)).toBeInTheDocument();
    }
  });

  it("refuses to preview a file that changed and reports a failed download", async () => {
    const { page, dialog } = await openDocuments({
      api: (api) => api.get(`${DOCS}/3/file`, respond(410, { message: "File is gone" })),
    });
    await page.user.click(await dialog.findByRole("button", { name: "Download" }));
    expect(await screen.findByText("Download failed")).toBeInTheDocument();
    page.api.get(`${DOCS}/3/file`, "other content");
    await page.user.click(dialog.getByRole("button", { name: "View" }));
    expect(await screen.findByText(/File content changed/)).toBeInTheDocument();
  });

  it("shows a load failure, then an empty read-only list", async () => {
    const replies = [respond(500), { documents: [], canEdit: false, canDelete: false }];
    const { page, dialog } = await openDocuments({ api: (api) => api.get(DOCS, () => replies.shift()) });
    expect(await dialog.findByText("Could not load documents.")).toBeInTheDocument();
    await page.user.click(dialog.getByRole("button", { name: "Try again" }));
    expect(await dialog.findByText("No documents uploaded yet.")).toBeInTheDocument();
    expect(dialog.queryByRole("button", { name: "Upload file" })).toBeNull();
  });
});
