/**
 * Transporter statement loading edge cases: an all-time period asks for the
 * whole ledger, server errors without a JSON message still say what failed, a
 * reply for a different account is refused, and a rejected due date is reported.
 */
import { defined } from "@shared/defined";
import React from "react";
import { screen, waitFor } from "@testing-library/react";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";
import TransporterStatement from "@/pages/transporterstatement/TransporterStatement";

const STATEMENT_URL = "/api/transporter-statement/21/statement";
const STATEMENT = {
  account: { id: 21, name: "Musa Haulage", code: "T-21", openingBalance: "0", openingBalanceSide: "Cr" },
  paymentTermsDays: 30,
  openingBalance: "0.00",
  closingBalance: "750.00",
  rows: [
    {
      id: 3,
      voucherId: 103,
      voucherNumber: "JV-3",
      voucherType: "journal",
      date: "2026-10-03",
      description: "Haulage leg 3",
      narration: "",
      debit: null,
      credit: "750.00",
      runningBalance: "750.00",
      numberPlate: "ABZ 123",
      offloadDate: "2026-10-03",
      dateToBePaid: null,
      hasManualDueDate: false,
      containerNumber: "MSKU3",
      status: null,
      paidAmount: null,
    },
  ],
};

async function open(api?: RenderPageOptions["api"]) {
  const page = renderPage(<TransporterStatement />, {
    api: (a) => {
      a.get("/api/transporter-statement/transporters", [
        {
          id: 21,
          name: "Musa Haulage",
          code: "T-21",
          accountType: "Liability",
          openingBalance: "0",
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

describe("Transporter statement — loading edge cases", () => {
  it("asks for the whole ledger when the period is all time", async () => {
    const page = await open();
    await screen.findByTestId("row-statement-3");
    await page.user.click(screen.getByTestId("transporter-statement-period"));
    await page.user.click(await screen.findByTestId("period-preset-all-time"));
    await waitFor(() => {
      const last = defined(page.api.callsTo("GET", STATEMENT_URL).at(-1), "....callsTo('GET', STATEMENT_URL).at(-1)");
      expect(last.query.has("dateFrom")).toBe(false);
      expect(last.query.has("dateTo")).toBe(false);
    });
    expect(await screen.findByTestId("row-statement-3")).toHaveTextContent("Haulage leg 3");
  });

  it("names the status when the server error carries no message", async () => {
    await open((a) => a.get(STATEMENT_URL, respond(503, {})));
    expect(await screen.findByText(/Server error 503/)).toBeInTheDocument();
    expect(screen.queryByTestId("row-statement-3")).toBeNull();
  });

  it("names the status when the server error is not JSON", async () => {
    const page = renderPage(<TransporterStatement />, {
      api: (a) =>
        a.get("/api/transporter-statement/transporters", [
          {
            id: 21,
            name: "Musa Haulage",
            code: "T-21",
            accountType: "Liability",
            openingBalance: "0",
            openingBalanceSide: "Cr",
          },
        ]),
    });
    const fakeFetch = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.includes(STATEMENT_URL)) {
        return new Response("<html>Bad gateway</html>", { status: 502, headers: { "Content-Type": "text/html" } });
      }
      return fakeFetch(input, init);
    }) as typeof fetch;
    try {
      await page.user.click(await screen.findByTestId("trigger-transporter"));
      await page.user.click(await screen.findByRole("option", { name: /Musa Haulage/ }));
      expect(await screen.findByText(/Server error 502/)).toBeInTheDocument();
    } finally {
      globalThis.fetch = fakeFetch;
    }
  });

  it("refuses a statement that belongs to a different account", async () => {
    await open((a) => a.get(STATEMENT_URL, { ...STATEMENT, account: { ...STATEMENT.account, id: 99 } }));
    expect(await screen.findByText(/The server did not return the selected statement/)).toBeInTheDocument();
    expect(screen.queryByTestId("row-statement-3")).toBeNull();
  });

  it("refuses a statement without rows", async () => {
    await open((a) => a.get(STATEMENT_URL, { ...STATEMENT, rows: null }));
    expect(await screen.findByText(/The server did not return the selected statement/)).toBeInTheDocument();
  });

  it("reports a due date the server rejects", async () => {
    const page = await open((a) =>
      a.put("/api/transporter-entry-due-dates/:id", respond(422, { message: "Due date is before the charge" }))
    );
    await page.user.click(await screen.findByTestId("cell-due-date-3"));
    await page.user.type(screen.getByLabelText("Date to be Paid"), "2026-09-01");
    await page.user.click(screen.getByTestId("btn-due-save-3"));
    expect(await screen.findByText("Failed to save due date")).toBeInTheDocument();
    expect(page.sent("PUT", "/api/transporter-entry-due-dates/3")).toEqual([{ dueDate: "2026-09-01" }]);
  });
});
