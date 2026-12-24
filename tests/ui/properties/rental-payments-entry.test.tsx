/** Recording rent: one unit at a time and several tenants together. */
import { describe, expect, it } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { choose, fill } from "../pageControls";
import { respond } from "../pageHarness";
import { ERP, FACTORY, PROPERTIES, contract, month, openRentals, openUnit, today, unit } from "./rentalPage";

const pay = (label: string | RegExp) => screen.getByRole("button", { name: label });

describe("one unit's payment", () => {
  it("receives Properties rent into the rent cashbox by default and splits it over the months", async () => {
    const { page } = openRentals({ detail: { ledger: [month(1, 1), month(2, 2), month(3, 3)] } });
    const dialog = await openUnit(page, "A1", "Payment");
    expect(await dialog.findByLabelText("Received into (Properties account)")).toHaveTextContent("Rent cashbox");
    fill(dialog.getByLabelText("Amount Received (USD)"), "450");
    fill(dialog.getByLabelText("Payment Date"), "2026-03-10");
    fill(dialog.getByLabelText("Notes"), "Cash in hand");
    expect(dialog.getByText("Jan 2026").nextElementSibling).toHaveTextContent("$200");
    expect(dialog.getByText("Mar 2026").nextElementSibling).toHaveTextContent("$50");
    await page.user.click(pay("Confirm Payment"));
    expect(await screen.findByText("Payment recorded")).toBeInTheDocument();
    expect(page.sent("POST", `${PROPERTIES}/payments`)).toEqual([
      {
        contractId: 1,
        cashAccountId: 72,
        amount: "450",
        paymentDate: "2026-03-10",
        notes: "Cash in hand",
        currency: "USD",
        exchangeRate: "1",
        scheduleFuturePayment: false,
        clientRequestId: expect.any(String),
      },
    ]);
    expect(dialog.getByLabelText("Amount Received (USD)")).toHaveValue("");
  });

  it("retries an unchanged payment under the same request and a changed one under a new request", async () => {
    const { page } = openRentals({
      api: (api) => api.post(`${PROPERTIES}/payments`, respond(500, { message: "Connection lost" })),
    });
    const dialog = await openUnit(page, "A1");
    await waitFor(() =>
      expect(dialog.getByLabelText("Received into (Properties account)")).toHaveTextContent("Rent cashbox")
    );
    const amount = dialog.getByLabelText("Amount Received (USD)");
    fill(amount, "200");
    await page.user.click(pay("Confirm Payment"));
    expect(await screen.findByText("Connection lost")).toBeInTheDocument();
    await page.user.click(pay("Confirm Payment"));
    await waitFor(() => expect(page.sent("POST", `${PROPERTIES}/payments`)).toHaveLength(2));
    await waitFor(() => expect(pay("Confirm Payment")).toBeEnabled());
    fill(amount, "201");
    await page.user.click(pay("Confirm Payment"));
    await waitFor(() => expect(page.sent("POST", `${PROPERTIES}/payments`)).toHaveLength(3));
    const ids = (page.sent("POST", `${PROPERTIES}/payments`) as Array<{ clientRequestId: string }>).map(
      (body) => body.clientRequestId
    );
    expect(ids[1]).toBe(ids[0]);
    expect(ids[2]).not.toBe(ids[0]);
  });

  it("schedules shop rent paid out of a chosen account for a later date", async () => {
    const { page } = openRentals({
      module: "ERP",
      units: [unit(1, "S1", { unitType: "SHOP", contract: contract(1, { currency: "CFA" }) })],
      api: (api) => api.post(`${ERP}/payments`, { scheduled: true }),
    });
    const dialog = await openUnit(page, "S1", "Payment");
    expect(dialog.getByText(/uses the latest company rate on or before the payment date/)).toBeInTheDocument();
    expect(dialog.getByText(/Select a cash\/bank account so this payment is posted/)).toBeInTheDocument();
    expect(dialog.queryByLabelText(/Exchange Rate/)).toBeNull();
    expect(pay("Record rent paid")).toBeDisabled();
    await choose(page, dialog.getByLabelText("Pay from"), "Main cash");
    fill(dialog.getByLabelText("Amount Paid (CFA)"), "125000");
    fill(dialog.getByLabelText("Payment Date"), "2999-01-05");
    await page.user.click(dialog.getByRole("switch", { name: /Schedule future payment/ }));
    await page.user.click(pay("Schedule rent payment"));
    expect(await screen.findByText("Payment scheduled")).toBeInTheDocument();
    expect(screen.getByText(/125000.00 scheduled for 2999-01-05/)).toBeInTheDocument();
    expect(page.sent("POST", `${ERP}/payments`)).toEqual([
      expect.objectContaining({ cashAccountId: 71, amount: "125000", currency: "CFA", scheduleFuturePayment: true }),
    ]);
  });

  it("asks for a rate in another currency and drops it on return to dollars", async () => {
    const { page } = openRentals({ module: "FACTORY" });
    const dialog = await openUnit(page, "A1", "Payment");
    await choose(page, dialog.getByRole("combobox", { name: "Currency" }), "EUR");
    fill(dialog.getByLabelText("Exchange Rate (1 USD = ? EUR)"), "0.92");
    await choose(page, dialog.getByLabelText("Account"), "Main cash");
    fill(dialog.getByLabelText("Amount Received (EUR)"), "184");
    await page.user.click(pay("Confirm Payment"));
    await waitFor(() =>
      expect(page.sent("POST", `${FACTORY}/payments`)).toEqual([
        expect.objectContaining({ currency: "EUR", exchangeRate: "0.92", amount: "184" }),
      ])
    );
    await choose(page, dialog.getByRole("combobox", { name: "Currency" }), "USD");
    fill(dialog.getByLabelText("Amount Received (USD)"), "200");
    await waitFor(() => expect(pay("Confirm Payment")).toBeEnabled());
    await page.user.click(pay("Confirm Payment"));
    await waitFor(() => expect(page.sent("POST", `${FACTORY}/payments`)).toHaveLength(2));
    expect(page.sent("POST", `${FACTORY}/payments`)[1]).toMatchObject({ currency: "USD", exchangeRate: "1" });
  });
});

describe("paying several tenants", () => {
  const units = [
    unit(1, "A1", { outstanding: 200 }),
    unit(2, "A2", { outstanding: -50 }),
    unit(3, "A3", { outstanding: 120, contract: contract(3, { currency: "EUR" }) }),
  ];
  async function select(names: string[], options: Parameters<typeof openRentals>[0] = {}) {
    const rental = openRentals({ units, ...options });
    for (const name of names)
      await rental.page.user.click(await screen.findByRole("checkbox", { name: `Select ${name}` }));
    await rental.page.user.click(screen.getByRole("button", { name: `Pay Selected (${names.length})` }));
    await screen.findByText(`Bulk Payment — ${names.length} Units`);
    return rental;
  }

  it("posts only the amounts entered, one request per tenant", async () => {
    const { page } = await select(["A1", "A2"], {
      api: (api) =>
        api.post(`${PROPERTIES}/payments/bulk`, {
          processed: 2,
          results: [
            { contractId: 1, paymentGroupId: "g1" },
            { contractId: 2, paymentGroupId: "g2" },
          ],
        }),
    });
    expect(screen.getByLabelText("Amount to Pay A1")).toHaveValue("200");
    expect(screen.getByLabelText("Amount to Pay A2")).toHaveValue("");
    fill(screen.getByLabelText("Amount to Pay A2"), "75.5");
    expect(screen.getByRole("cell", { name: "$275.5" })).toBeInTheDocument();
    fill(screen.getByLabelText("Notes (optional)"), "March rent");
    await page.user.click(pay("Confirm Bulk Payment"));
    expect(await screen.findByText("2 tenant(s) paid")).toBeInTheDocument();
    const [body] = page.sent("POST", `${PROPERTIES}/payments/bulk`) as Array<{
      items: Array<{ clientRequestId: string }>;
    }>;
    const item = {
      cashAccountId: 72,
      currency: "USD",
      paymentDate: today(),
      notes: "March rent",
      scheduleFuturePayment: false,
    };
    const id = body.items[0].clientRequestId.replace(/:0$/, "");
    expect(body.items).toEqual([
      { ...item, contractId: 1, amount: "200", clientRequestId: `${id}:0` },
      { ...item, contractId: 2, amount: "75.5", clientRequestId: `${id}:1` },
    ]);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("button", { name: /Pay Selected/ })).toBeNull();
  });

  it("never sends a tenant again after a partial success", async () => {
    const replies = [
      {
        processed: 2,
        results: [
          { contractId: 1, paymentGroupId: "g1" },
          { contractId: 2, error: "Contract ended" },
        ],
      },
      { processed: 0, results: [{ contractId: 2 }] },
    ];
    const { page } = await select(["A1", "A2"], {
      api: (api) => api.post(`${PROPERTIES}/payments/bulk`, () => replies.shift()),
    });
    fill(screen.getByLabelText("Amount to Pay A2"), "75");
    await page.user.click(pay("Confirm Bulk Payment"));
    expect(await screen.findByText("1 processed; some payments need attention")).toBeInTheDocument();
    expect(screen.getByText("Contract 2: Contract ended")).toBeInTheDocument();
    expect(screen.getByLabelText("Amount to Pay A1")).toHaveValue("");
    await page.user.click(pay("Confirm Bulk Payment"));
    expect(await screen.findByText(/Not all payment results were confirmed/)).toBeInTheDocument();
    expect(page.sent("POST", `${PROPERTIES}/payments/bulk`)[1]).toMatchObject({ items: [{ contractId: 2 }] });
  });

  it("refuses two currencies in one payment and reports a refusal", async () => {
    const { page } = await select(["A1", "A3"], {
      api: (api) => api.post(`${PROPERTIES}/payments/bulk`, respond(409, { message: "Period is closed" })),
    });
    expect(screen.getByRole("cell", { name: "Select one currency" })).toBeInTheDocument();
    expect(pay("Confirm Bulk Payment")).toBeDisabled();
    fill(screen.getByLabelText("Amount to Pay A3"), "");
    await page.user.click(pay("Confirm Bulk Payment"));
    expect(await screen.findByText("Period is closed")).toBeInTheDocument();
    await page.user.click(pay("Cancel"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("schedules a bulk payment for a later date", async () => {
    const { page } = await select(["A1", "A2"], {
      api: (api) =>
        api.post(`${PROPERTIES}/payments/bulk`, {
          processed: 1,
          results: [{ contractId: 1, paymentGroupId: "g1", scheduled: true }],
        }),
    });
    fill(screen.getByLabelText("Payment Date"), "2999-02-01");
    await page.user.click(screen.getByRole("switch", { name: /Schedule future payments/ }));
    await page.user.click(pay("Confirm Bulk Payment"));
    expect(await screen.findByText("1 tenant(s) scheduled for 2999-02-01")).toBeInTheDocument();
    expect(page.sent("POST", `${PROPERTIES}/payments/bulk`)[0]).toMatchObject({
      items: [{ paymentDate: "2999-02-01", scheduleFuturePayment: true }],
    });
  });
});
