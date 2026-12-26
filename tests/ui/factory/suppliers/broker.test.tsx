/** The broker screen: its linked suppliers, their containers, payments and currency settlements. */
import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { respond, type RenderPageOptions } from "../../pageHarness";
import { BALANCES, SUPPLIERS, choose, company, dialog, openSuppliers, pick, supplier, type } from "./suppliersPage";
import { statement } from "./supplierStatement";

const BULK = `${SUPPLIERS}/1/bulk-fx-settlement`;
const FX = "/api/factory/supplier-fx-transfers";
const PAYMENTS = "/api/factory/supplier-payments";
const direct = (id: number, extra: object = {}) => ({
  id,
  containerNumber: `CONT-${id}`,
  status: "OTW",
  currencyCode: "EUR",
  totalKg: "20500",
  ratePerKg: "1",
  finalPayableAmount: "900.5",
  arrivalDate: "2026-04-02",
  origin: "Lyon",
  ...extra,
});

async function openBroker(options: RenderPageOptions = {}) {
  const page = openSuppliers({
    ...options,
    api: (api) => {
      api.get(BALANCES, [...company(), supplier(7, "Zed Brokers", { isBroker: true })]);
      api.get(`${SUPPLIERS}/1/broker-statement`, {
        currencyLedgers: [
          { currencyCode: "EUR", netBalance: "400", isBrokerPool: true },
          { currencyCode: "USD", netBalance: "-30", isBrokerPool: true },
          { currencyCode: "GBP", netBalance: "12", isBrokerPool: false },
          { currencyCode: "CHF", netBalance: "-8", isBrokerPool: false },
          { currencyCode: "TRY", netBalance: null },
        ],
      });
      api.get(`${SUPPLIERS}/1/direct-containers`, [
        direct(31),
        direct(32, { currencyCode: "USD", origin: null, finalPayableAmount: "70" }),
        direct(33, { totalKg: null, finalPayableAmount: null, arrivalDate: null }),
      ]);
      options.api?.(api);
    },
  });
  await page.user.click(await screen.findByTestId("btn-view-supplier-1"));
  await screen.findByText(/3 direct containers/);
  return page;
}
const child = (id: number) => within(screen.getByTestId(`row-child-supplier-${id}`));

describe("broker screen", () => {
  it("shows the pools, containers on the way and linked suppliers", async () => {
    const page = await openBroker();
    expect(screen.getByTestId("text-parent-supplier-name")).toHaveTextContent("Atlas Brokers");
    const pools = { EUR: "EUR 400.00", USD: "$30.00", GBP: "GBP 12.00", CHF: "CHF 8.00" };
    for (const [code, text] of Object.entries(pools))
      expect(await screen.findByTestId(`text-pool-balance-${code}`)).toHaveTextContent(text);
    for (const label of ["Received", "Owed", "Payable to suppliers", "Overpaid"])
      expect(screen.getByText(label)).toBeInTheDocument();
    expect(screen.getByTestId("card-otw-containers")).toHaveTextContent("4EUR 2USD 1Other 1");
    expect(child(2).getByText(/1 OTW/)).toBeInTheDocument();
    expect(child(3).getByText("Inactive")).toBeInTheDocument();
    expect(child(3).queryByTitle("Record Payment")).toBeNull();
    await page.user.click(screen.getByTestId("button-back-from-parent-view"));
    expect(await screen.findByTestId("factory-suppliers-directory")).toBeInTheDocument();
  });

  it("assigns containers to one supplier without dragging them along to the next", async () => {
    let left = [direct(31), direct(32), direct(33)];
    const page = await openBroker({
      api: (api) => {
        api.get(BALANCES, [...company(), supplier(8, "Metz Rags", { parentId: 1 })]);
        api.get(`${SUPPLIERS}/1/direct-containers`, () => left);
        api.post("/api/factory/containers/:id/move-supplier", ({ params }) => {
          if (params.id === "33") return respond(400, { message: "Container is locked" });
          left = left.filter((row) => row.id !== Number(params.id));
          return { toSupplierName: "Lyon Textiles", fromSupplierName: "Atlas Brokers" };
        });
      },
    });
    await page.user.click(child(2).getByRole("button", { name: "Assign Containers" }));
    let assign = await dialog(/Assign Containers/);
    await page.user.click(assign.getByRole("button", { name: "Select All" }));
    await page.user.click(assign.getByRole("button", { name: "Deselect All" }));
    type(assign.getByPlaceholderText("Search containers..."), "31");
    await page.user.click(assign.getByRole("checkbox"));
    await page.user.click(assign.getByRole("button", { name: "Assign 1 Container" }));
    expect(await screen.findByText("1 container assigned to Lyon Textiles")).toBeInTheDocument();

    await page.user.click(child(8).getByRole("button", { name: "Assign Containers" }));
    assign = await dialog(/Assign Containers.*Metz Rags/);
    expect(assign.getByRole("button", { name: "Assign Containers" })).toBeDisabled();
    expect(assign.queryByText("CONT-31")).toBeNull();
    await page.user.click(assign.getAllByRole("checkbox")[1]);
    await page.user.click(assign.getByRole("button", { name: "Assign 1 Container" }));
    expect(await screen.findByText(/Container is locked/)).toBeInTheDocument();
    await page.user.click(assign.getByRole("button", { name: "Cancel" }));
    expect(page.writes().map(({ path, body }) => [path, body])).toEqual([
      ["/api/factory/containers/31/move-supplier", { targetSupplierId: 2 }],
      ["/api/factory/containers/33/move-supplier", { targetSupplierId: 8 }],
    ]);
  });

  it("moves a linked supplier to another broker, or unlinks it", async () => {
    const page = await openBroker({ api: (api) => api.patch(`${SUPPLIERS}/2`, {}) });
    for (const [option, button, message, parentId] of [
      ["Zed Brokers", "Confirm Move", "Supplier moved to another broker", 7],
      ["Unlink — standalone supplier", "Confirm Unlink", "Supplier unlinked", null],
    ] as const) {
      await page.user.click(child(2).getByRole("button", { name: "Change Broker / Unlink" }));
      const link = await dialog("Change Broker / Unlink Supplier");
      expect(link.getByTestId("button-confirm-supplier-broker-link")).toBeDisabled();
      await pick(page, link.getByRole("combobox", { name: "New broker" }), option);
      await page.user.click(link.getByRole("button", { name: button }));
      expect(await screen.findByText(message)).toBeInTheDocument();
      expect(page.sent("PATCH", `${SUPPLIERS}/2`).at(-1)).toEqual({ id: 2, parentId, isBroker: false });
    }
  });

  it("records a payment in another currency and starts the next one empty", async () => {
    let answer: object = respond(409, { message: "Set the EUR rate first" });
    const page = await openBroker({
      api: (api) => {
        api.get("/api/accounts/picker", [{ id: 70, name: "Cash box", code: "100" }]);
        api.get(/ledger-accounts|accounts/, [{ id: 70, name: "Cash box", code: "100" }]);
        api.post(PAYMENTS, () => answer);
      },
    });
    await page.user.click(child(2).getByTitle("Record Payment"));
    let pay = await dialog("Record Payment");
    await pick(page, pay.getByRole("combobox", { name: "Currency" }), "EUR");
    type(pay.getByRole("textbox", { name: "Amount (EUR)" }), "100");
    type(pay.getByRole("textbox", { name: /FX Rate/ }), "0.8");
    expect(pay.getByText(/125\.00/)).toBeInTheDocument();
    type(pay.getByLabelText("Entry Date"), "2026-05-01");
    type(pay.getByLabelText(/Effective Date/), "2026-05-03");
    type(pay.getByLabelText("Notes"), "deposit");
    expect(pay.getByTestId("button-submit-payment")).toBeDisabled();
    await page.user.click(pay.getByTestId("select-payment-account"));
    await page.user.click(await screen.findByText("Cash box"));
    await page.user.click(pay.getByTestId("button-submit-payment"));
    expect(await screen.findByText(/Set the EUR rate first/)).toBeInTheDocument();
    answer = {};
    await page.user.click(pay.getByTestId("button-submit-payment"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(page.sent("POST", PAYMENTS)[1]).toMatchObject({
      supplierId: 2,
      date: "2026-05-01",
      amount: "100",
      currencyCode: "EUR",
      fxRateToUsd: "0.8",
      amountUsd: "125.0000",
      paidFromAccountId: 70,
      notes: "deposit",
      effectiveDate: "2026-05-03",
    });
    await page.user.click(child(2).getByTitle("Record Payment"));
    pay = await dialog("Record Payment");
    expect(pay.getByRole("textbox", { name: "Amount (USD)" })).toHaveValue("");
    await page.user.click(pay.getByRole("button", { name: "Cancel" }));
  });

  it("settles a linked supplier's currency into the broker", async () => {
    let answer: object = respond(400, { message: "Period is closed" });
    const page = await openBroker({ api: (api) => api.post(FX, () => answer) });
    await page.user.click(screen.getByTestId("button-fx-child-2-EUR"));
    const settle = await dialog("Settle EUR to Broker");
    expect(settle.getByRole("textbox", { name: "Amount (EUR)" })).toHaveValue("250.00");
    expect(settle.getByTestId("button-submit-fx-conversion")).toBeDisabled();
    await page.user.click(settle.getByRole("button", { name: "Commission" }));
    expect(settle.getByRole("textbox", { name: "Amount (EUR)" })).toHaveValue("0.00");
    await page.user.click(settle.getByRole("button", { name: "Both" }));
    await page.user.click(settle.getByRole("button", { name: "Supplier Balance" }));
    type(settle.getByRole("textbox", { name: "Amount (EUR)" }), "200");
    type(settle.getByRole("textbox", { name: /Exchange Rate/ }), "1.25");
    type(settle.getByLabelText("Entry Date"), "2026-05-01");
    type(settle.getByLabelText("Notes"), "May");
    await waitFor(() => expect(settle.getByTestId("button-submit-fx-conversion")).toBeEnabled());
    await page.user.click(settle.getByTestId("button-submit-fx-conversion"));
    expect(await screen.findByText(/Period is closed/)).toBeInTheDocument();
    answer = {};
    await page.user.click(settle.getByTestId("button-submit-fx-conversion"));
    expect(await screen.findByText("FX Transfer recorded")).toBeInTheDocument();
    expect(page.sent("POST", FX)[1]).toMatchObject({
      fromSupplierId: 2,
      toSupplierId: 1,
      fromCurrencyCode: "EUR",
      fromAmount: "200",
      fxRateToUsd: "0.800000",
      toAmountUsd: "250.0000",
      date: "2026-05-01",
      notes: "May",
      sourceType: "supplier",
    });
  });

  it("opens a linked supplier's statement, and adds a supplier here", async () => {
    const page = await openBroker({ api: (api) => api.get(`${SUPPLIERS}/2/statement`, statement()) });
    await page.user.click(screen.getByTestId("button-add-linked-supplier"));
    const form = await dialog("Add New Supplier");
    expect(form.getByRole("combobox", { name: "Parent Broker" })).toHaveTextContent("Atlas Brokers");
    await page.user.click(form.getByRole("button", { name: "Cancel" }));
    await page.user.click(child(2).getByRole("button", { name: "Lyon Textiles" }));
    await page.user.click(await screen.findByTestId("button-back-suppliers"));
    expect(await screen.findByTestId("text-parent-supplier-name")).toBeInTheDocument();
  });
});

describe("bulk settlement across a broker's suppliers", () => {
  it("previews the split, lets it be corrected, then records exactly what was previewed", async () => {
    const answers: object[] = [
      respond(400, { message: "Nothing to settle" }),
      {
        dryRun: true,
        totalAllocated: "300",
        totalUsd: "330",
        transfers: [
          { supplierId: 2, supplierName: "Lyon Textiles", allocated: "300", toAmountUsd: "330", overpayment: "50" },
        ],
      },
      respond(409, { message: "Balances moved" }),
      { success: true },
    ];
    const page = openSuppliers({ api: (api) => api.post(BULK, () => answers.shift() ?? {}) });
    await choose(page, 1, "Bulk FX Settlement");
    const bulk = await dialog(/Bulk FX Settlement.*Atlas Brokers/);
    expect(bulk.getByLabelText("Currency")).toHaveValue("EUR");
    type(bulk.getByLabelText("Currency"), "eur");
    type(bulk.getByLabelText("Total Amount"), "300");
    type(bulk.getByLabelText(/1 EUR = X USD/), "1.1");
    type(bulk.getByLabelText("Entry Date"), "2026-05-01");
    await page.user.click(bulk.getByRole("button", { name: "Preview Settlement" }));
    expect(await screen.findByText(/Nothing to settle/)).toBeInTheDocument();
    await page.user.click(bulk.getByRole("button", { name: "Preview Settlement" }));
    expect(await bulk.findByText(/overpayment \(will show as CR\)/)).toHaveTextContent("EUR 50.00");
    await page.user.click(bulk.getByTestId("button-bulk-fx-confirm"));
    expect(await screen.findByText(/Balances moved/)).toBeInTheDocument();
    await page.user.click(bulk.getByTestId("button-bulk-fx-confirm"));
    expect(await screen.findByText("Bulk FX Settlement recorded")).toBeInTheDocument();
    const form = {
      fromCurrencyCode: "EUR",
      totalAmount: "300",
      fxRateToUsd: "1.1",
      date: "2026-05-01",
      order: "oldest",
    };
    const sent = page.sent("POST", BULK);
    expect(sent[1]).toMatchObject({ ...form, dryRun: true });
    expect(sent[3]).toMatchObject(form);
    expect(sent[3]).not.toHaveProperty("dryRun");
  });
});
