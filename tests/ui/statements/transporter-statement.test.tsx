/**
 * Transporter statement: a haulier's account, credit-positive (what we owe),
 * with due dates per charge, FIFO payment status, payment-terms settings and
 * image export / WhatsApp sending.
 */
import React from "react";
import { screen, waitFor, within } from "@testing-library/react";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";
import TransporterStatement from "@/pages/transporterstatement/TransporterStatement";

vi.mock("html2canvas", () => ({
  default: vi.fn(async () => ({ toDataURL: () => "data:image/png;base64,STATEMENT" })),
}));

const STATEMENT_URL = "/api/transporter-statement/21/statement";
const row = (id: number, debit: string | null, credit: string | null, balance: string, over = {}) => ({
  id,
  voucherId: 100 + id,
  voucherNumber: `JV-${id}`,
  voucherType: "journal",
  date: `2026-10-0${id}`,
  description: `Haulage leg ${id}`,
  narration: "",
  debit,
  credit,
  runningBalance: balance,
  numberPlate: `ABZ 12${id}`,
  offloadDate: `2026-10-0${id}`,
  dateToBePaid: null,
  hasManualDueDate: false,
  containerNumber: `MSKU${id}`,
  status: null,
  paidAmount: null,
  ...over,
});
// Opening 100 Cr; a 1,500 haulage charge (500 already paid, overdue); a 500 payment.
const STATEMENT = {
  account: { id: 21, name: "Musa Haulage", code: "T-21", openingBalance: "100", openingBalanceSide: "Cr" },
  paymentTermsDays: 30,
  openingBalance: "100.00",
  closingBalance: "1100.00",
  rows: [
    row(1, null, "1500.00", "1600.00", { status: "partial", paidAmount: "500.00", dateToBePaid: "2020-01-15" }),
    row(2, "500.00", null, "1100.00"),
  ],
};

async function open(api?: RenderPageOptions["api"], role = "Admin") {
  const page = renderPage(<TransporterStatement />, {
    role,
    api: (a) => {
      a.get("/api/transporter-statement/transporters", [
        {
          id: 21,
          name: "Musa Haulage",
          code: "T-21",
          accountType: "Liability",
          openingBalance: "100",
          openingBalanceSide: "Cr",
        },
      ]);
      a.get(STATEMENT_URL, STATEMENT);
      api?.(a);
    },
  });
  await page.user.click(await screen.findByTestId("trigger-transporter"));
  await page.user.click(await screen.findByRole("option", { name: /Musa Haulage/ }));
  return page;
}

describe("Transporter statement", () => {
  it("shows charges, payments, the running balance and what is still owed", async () => {
    const page = await open();
    const charge = await screen.findByTestId("row-statement-1");
    expect(charge).toHaveTextContent("Haulage leg 1ABZ 1211,500.001,600.00");
    expect(within(charge).getByTestId("badge-status-partial")).toHaveTextContent("Partial · 1,000.00 left");
    expect(screen.getByTestId("row-statement-2")).toHaveTextContent("500.001,100.00");
    expect(screen.getByText("Opening Balance").closest("tr")).toHaveTextContent("100.00");
    expect(screen.getByText("Closing Balance").closest("tr")).toHaveTextContent("500.001,500.001,100.00Cr");
    expect(screen.getByText("Total Paid:").nextSibling).toHaveTextContent("500.00");
    expect(screen.getByText("Total Charged:").nextSibling).toHaveTextContent("1,500.00");
    expect(screen.getByText("Outstanding:").nextSibling).toHaveTextContent("1,100.00Cr");
    expect(screen.getByText("1 overdue")).toBeInTheDocument();
    const period = page.api.callsTo("GET", STATEMENT_URL)[0].query;
    expect(period.get("dateFrom")).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(period.get("dateTo")).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("reports a statement that fails to load", async () => {
    await open((a) => a.get(STATEMENT_URL, respond(500, { message: "Ledger unavailable" })));
    expect(await screen.findByText(/Ledger unavailable/)).toBeInTheDocument();
  });

  it("sets a manual due date on a charge", async () => {
    const page = await open((a) => a.put("/api/transporter-entry-due-dates/:id", { ok: true }));
    await page.user.click(await screen.findByTestId("cell-due-date-2"));
    const input = screen.getByLabelText("Date to be Paid");
    await page.user.type(input, "2026-12-20");
    await page.user.click(screen.getByTestId("btn-due-save-2"));
    await waitFor(() =>
      expect(page.sent("PUT", "/api/transporter-entry-due-dates/2")).toEqual([{ dueDate: "2026-12-20" }])
    );
  });

  it("discards a cancelled due-date edit", async () => {
    const page = await open();
    await page.user.click(await screen.findByTestId("cell-due-date-1"));
    await page.user.clear(screen.getByLabelText("Date to be Paid"));
    await page.user.click(screen.getByTestId("btn-due-cancel-1"));
    expect(screen.getByTestId("cell-due-date-1")).toHaveTextContent("15/01/2020");
    expect(page.writes()).toEqual([]);
  });

  it("saves the payment terms used to compute due dates", async () => {
    const page = await open((a) => a.put("/api/transporter-statement/21/settings", { ok: true }));
    await page.user.click(await screen.findByTestId("btn-transporter-settings"));
    const days = await screen.findByTestId("input-payment-days");
    expect(days).toHaveValue("30");
    await page.user.clear(days);
    await page.user.type(days, "45");
    await page.user.click(screen.getByTestId("btn-save-payment-settings"));
    await waitFor(() =>
      expect(page.sent("PUT", "/api/transporter-statement/21/settings")).toEqual([{ paymentTermsDays: 45 }])
    );
    expect(await screen.findByText("Settings saved")).toBeInTheDocument();
  });

  it("re-runs the FIFO payment allocation", async () => {
    const page = await open((a) => a.post("/api/transporter-statement/21/reallocate", { ok: true }));
    await page.user.click(await screen.findByTestId("btn-reallocate"));
    await waitFor(() => expect(page.sent("POST", "/api/transporter-statement/21/reallocate")).toEqual([{}]));
    expect(await screen.findByText("Allocations updated")).toBeInTheDocument();
  });

  it("reports a failed reallocation", async () => {
    const page = await open((a) =>
      a.post("/api/transporter-statement/21/reallocate", respond(409, { message: "Period is locked" }))
    );
    await page.user.click(await screen.findByTestId("btn-reallocate"));
    expect(await screen.findByText("Reallocation failed")).toBeInTheDocument();
  });

  it("sends the statement image to WhatsApp for the period", async () => {
    const page = await open((a) => a.post("/api/transporter-statement/21/send-whatsapp", { sent: 2 }));
    await page.user.click(await screen.findByTestId("btn-send-whatsapp"));
    await waitFor(() => expect(page.sent("POST", "/api/transporter-statement/21/send-whatsapp")).toHaveLength(1));
    const sent = page.sent("POST", "/api/transporter-statement/21/send-whatsapp")[0] as Record<string, string>;
    expect(sent.imageBase64).toBe("data:image/png;base64,STATEMENT");
    expect(sent.dateFrom).toBe(page.api.callsTo("GET", STATEMENT_URL)[0].query.get("dateFrom"));
    expect(await screen.findByText("Delivered to 2 recipient(s).")).toBeInTheDocument();
  });

  it("exports the statement as an image", async () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    const page = await open();
    await page.user.click(await screen.findByTestId("btn-print"));
    expect(await screen.findByText("Statement saved as PNG image.")).toBeInTheDocument();
    expect(click).toHaveBeenCalledTimes(1);
    click.mockRestore();
  });

  it("says why the picture could not be saved and leaves nothing behind", async () => {
    const { default: html2canvas } = await import("html2canvas");
    vi.mocked(html2canvas).mockRejectedValueOnce(new Error("Canvas is too large"));
    const page = await open((a) =>
      a.get(STATEMENT_URL, {
        ...STATEMENT,
        rows: [row(1, null, "1500.00", "1600.00", { status: "paid" }), row(2, null, "20.00", "1620.00")],
      })
    );
    await page.user.click(await screen.findByTestId("btn-print"));
    expect(await screen.findByText("Canvas is too large")).toBeInTheDocument();
    const card = vi.mocked(html2canvas).mock.lastCall?.[0];
    expect(card?.textContent).toMatch(/Paid[\s\S]*Unpaid/);
    expect(card?.isConnected).toBe(false);
  });

  it("lets a view-only user read the statement without changing it", async () => {
    const page = await open(undefined, "View Only");
    await screen.findByTestId("row-statement-1");
    expect(screen.queryByTestId("btn-reallocate")).toBeNull();
    expect(screen.queryByTestId("btn-transporter-settings")).toBeNull();
    expect(page.writes()).toEqual([]);
  });
});
