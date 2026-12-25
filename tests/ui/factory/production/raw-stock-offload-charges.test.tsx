/**
 * Offloading a container that comes with charges: what is taken over from the
 * container and locked, charges in another currency and their exchange rate,
 * and the locked form of a container that was partly received before.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { OffloadDialog } from "@/pages/factory/production-raw-stock/OffloadDialog";
import type { OffloadContainer, OffloadPayload } from "@/pages/factory/production-raw-stock/offloadDialogTypes";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";
import { choose, FACTORY_AXE } from "../invoices/factoryTestKit";
import { openRawStock, SUPPLIERS } from "./rawStockFixtures";

const OFFLOAD = "/api/factory/raw-stock/offload";
const RATE = "/api/factory/fx-rates/latest/:currency";
const EURO: OffloadContainer = {
  id: 41,
  containerNumber: "MSKU4100",
  supplierName: "Atlas Rags",
  status: "ARRIVED",
  totalKg: "10000",
  currencyCode: "EUR",
  fxRateToUsd: "1.1",
  ratePerKg: "1",
};

async function pick(container: OffloadContainer, api?: RenderPageOptions["api"]) {
  const page = openRawStock({
    api: (fake) => {
      fake.get("/api/factory/raw-stock/available-containers", [container]);
      fake.get("/api/ledger-accounts", [{ id: 20, name: "Transport Payable", accountType: "Liability" }]);
      fake.post(OFFLOAD, { ok: true });
      api?.(fake);
    },
  });
  await page.user.click(await screen.findByTestId("button-offload-container"));
  const dialog = within(await screen.findByRole("dialog", { name: "Offload Container" }));
  await page.user.click(dialog.getByRole("combobox", { name: "Select Container" }));
  await page.user.click(await screen.findByRole("option", { name: /MSKU4100/ }));
  return { page, dialog };
}
async function confirm({ page, dialog }: Awaited<ReturnType<typeof pick>>) {
  await page.user.click(dialog.getByRole("button", { name: "Confirm Offload" }));
  await waitFor(() => expect(page.sent("POST", OFFLOAD)).toHaveLength(1));
  return page.sent("POST", OFFLOAD)[0];
}
/** Freight and other charges, in the order the form shows them. */
const money = (dialog: ReturnType<typeof within>) => dialog.getAllByPlaceholderText("0.00");
const currencies = (dialog: ReturnType<typeof within>) => dialog.getAllByRole("combobox", { name: "Currency" });

describe("A container in another currency without a rate", () => {
  it("cannot be offloaded until a rate exists, instead of being priced at 1", async () => {
    const { page, dialog } = await pick({ ...EURO, fxRateToUsd: null }, (api) =>
      api.get("/api/factory/fx-rates/:currency/:date", respond(404, { message: "No FX rate available" }))
    );
    expect(await dialog.findByText(/No EUR\/USD exchange rate was found for the offload date/)).toBeInTheDocument();
    expect(dialog.getByRole("button", { name: "Confirm Offload" })).toBeDisabled();
    expect(page.sent("POST", OFFLOAD)).toEqual([]);
  });
});

describe("Charges already on the container", () => {
  it("locks them and posts them to the suppliers they are owed to", async () => {
    const opened = await pick({
      ...EURO,
      freight: "500",
      freightSupplierId: 2,
      otherCharges: "80",
      otherChargesSupplierId: 3,
      commissionAmount: "100",
      commissionSupplierId: 2,
    });
    const [freight, other] = money(opened.dialog);
    expect(freight).toHaveValue("500");
    expect(freight).toBeDisabled();
    expect(other).toHaveValue("80");
    expect(other).toBeDisabled();
    for (const currency of currencies(opened.dialog)) expect(currency).toBeDisabled();
    expect(opened.dialog.getByText(/^1 EUR = 1.1 USD — freight will be posted/)).toBeInTheDocument();
    expect(opened.dialog.getByText(/^1 EUR = 1.1 USD — other charges will be posted/)).toBeInTheDocument();
    // (10,000 kg + 500 + 80 + 100) × 1.1 ÷ 10,000 kg
    expect(opened.dialog.getByText("$1.1748")).toBeInTheDocument();
    expect(await confirm(opened)).toMatchObject({
      fxRateToUsd: "1.1",
      freight: "500",
      freightCurrencyCode: "EUR",
      freightFxRate: "1.1",
      freightSupplierId: 2,
      otherCharges: "80",
      otherChargesSupplierId: 3,
      otherChargesFxRate: "1.1",
      commission: {
        personName: "Baltic Textiles",
        commissionType: "FIXED",
        commissionRate: "100",
        currencyCode: "EUR",
      },
    });
  });

  it("uses the company's own accounts, and an unnamed broker, when that is what was recorded", async () => {
    const opened = await pick({
      ...EURO,
      freight: "500",
      freightPaidBy: "own",
      freightOwnAccountId: 20,
      otherCharges: "80",
      otherChargesCurrencyCode: "USD",
      otherChargesAccountId: 20,
      commissionAmount: "100",
      commissionCurrencyCode: "USD",
    });
    expect(await confirm(opened)).toMatchObject({
      freightAccountId: 20,
      otherChargesAccountId: 20,
      otherChargesCurrencyCode: "USD",
      otherChargesFxRate: "1",
      commission: { personName: "Commission", currencyCode: "USD", fxRateToUsd: "1", fxRateDate: null },
    });
  });

  it("waits for the rate of a commission in a third currency, then sends it with its date", async () => {
    let answer: (reply: object) => void = () => undefined;
    const rate = new Promise<object>((resolve) => (answer = resolve));
    const opened = await pick({ ...EURO, commissionAmount: "100", commissionCurrencyCode: "GBP" }, (api) =>
      api.get(RATE, () => rate)
    );
    const button = opened.dialog.getByRole("button", { name: "Confirm Offload" });
    await waitFor(() => expect(button).toBeDisabled());
    answer({ rate: "1.25", date: "2026-12-01" });
    await waitFor(() => expect(button).toBeEnabled());
    expect(opened.dialog.queryByText(/Could not fetch the GBP/)).toBeNull();
    expect(await confirm(opened)).toMatchObject({
      commission: { currencyCode: "GBP", fxRateToUsd: "1.25", fxRateDate: "2026-12-01" },
    });
  });

  it("warns, without blocking, when the commission currency has no rate", async () => {
    const { dialog } = await pick({ ...EURO, commissionAmount: "100", commissionCurrencyCode: "GBP" }, (api) =>
      api.get(RATE, respond(404, { message: "No GBP rate" }))
    );
    expect(await dialog.findByText(/Could not fetch the GBP\/USD exchange rate automatically/)).toBeInTheDocument();
    expect(dialog.getByRole("button", { name: "Confirm Offload" })).toBeEnabled();
  });
});

describe("Charges entered while offloading", () => {
  const DOLLAR = { ...EURO, currencyCode: "USD", fxRateToUsd: "1" };

  it("converts charges in other currencies at the latest rate and back to dollars", async () => {
    const opened = await pick(DOLLAR, (api) =>
      api.get(RATE, ({ params }) => ({ rate: params.currency === "EUR" ? "1.2" : "1.3", date: "2026-12-01" }))
    );
    const { page, dialog } = opened;
    await page.user.type(money(dialog)[0], "100");
    await choose(page, currencies(dialog)[0], "EUR");
    expect(await dialog.findByText(/^1 EUR = 1.2 USD — freight/)).toBeInTheDocument();
    await page.user.type(money(dialog)[1], "50");
    await choose(page, currencies(dialog)[1], "GBP");
    expect(await dialog.findByText(/^1 GBP = 1.3 USD — other charges/)).toBeInTheDocument();
    await page.user.click(dialog.getByRole("button", { name: "Add" }));
    await page.user.type(dialog.getByPlaceholderText("Amount"), "10");
    await choose(page, currencies(dialog)[2], "EUR");
    expect(await dialog.findByText("1 EUR = 1.2 USD")).toBeInTheDocument();
    await choose(page, currencies(dialog)[2], "USD");
    expect(dialog.queryByText("1 EUR = 1.2 USD")).toBeNull();
    await choose(page, currencies(dialog)[1], "USD");
    await waitFor(() => expect(dialog.queryByText(/^1 GBP/)).toBeNull());
    const pickers = dialog.getAllByRole("combobox", { name: "Select account" });
    await page.user.click(pickers[pickers.length - 1]);
    await page.user.click(await screen.findByRole("option", { name: "Atlas Rags" }));
    expect(await confirm(opened)).toMatchObject({
      freight: "100",
      freightCurrencyCode: "EUR",
      freightFxRate: "1.2",
      otherCharges: "50",
      otherChargesCurrencyCode: "USD",
      otherChargesFxRate: "1",
      dutyStatus: "NONE",
      additionalCharges: [
        { description: "Additional Charge", amount: "10", currencyCode: "USD", fxRateToUsd: "1", supplierId: 1 },
      ],
    });
  });

  it("asks for a rate that cannot be loaded and does not offload without it", async () => {
    const opened = await pick(DOLLAR, (api) => api.get(RATE, respond(404, { message: "No rate" })));
    const { page, dialog } = opened;
    await page.user.click(dialog.getByRole("button", { name: "Add" }));
    await page.user.type(dialog.getByPlaceholderText("Amount"), "10");
    await choose(page, currencies(dialog)[2], "AUD");
    const button = dialog.getByRole("button", { name: "Confirm Offload" });
    const extraRate = await dialog.findByRole("textbox", { name: "Extra charge exchange rate" });
    expect(button).toBeDisabled();
    await page.user.type(extraRate, "0.65");
    await page.user.type(money(dialog)[0], "100");
    await choose(page, currencies(dialog)[0], "GBP");
    await page.user.type(await dialog.findByRole("textbox", { name: "Freight exchange rate" }), "1.3");
    await page.user.type(money(dialog)[1], "50");
    await choose(page, currencies(dialog)[1], "EUR");
    const otherRate = await dialog.findByRole("textbox", { name: "Other charges exchange rate" });
    expect(button).toBeDisabled();
    await page.user.type(otherRate, "1.1");
    const sent = (await confirm(opened)) as OffloadPayload;
    expect(sent).toMatchObject({ freightFxRate: "1.3", otherChargesFxRate: "1.1" });
    expect(sent.additionalCharges).toEqual([
      {
        description: "Additional Charge",
        amount: "10",
        currencyCode: "AUD",
        fxRateToUsd: "0.65",
        ledgerAccountId: null,
        supplierId: null,
      },
    ]);
  }, 20_000);

  it("falls back to the container's own rate only for a charge in the container's currency", async () => {
    const { page, dialog } = await pick(EURO, (api) => api.get(RATE, respond(404, { message: "No rate" })));
    await page.user.type(money(dialog)[0], "100");
    await choose(page, currencies(dialog)[0], "EUR");
    expect(await dialog.findByText(/^1 EUR = 1.1 USD — freight/)).toBeInTheDocument();
    await choose(page, currencies(dialog)[0], "GBP");
    expect(await dialog.findByRole("textbox", { name: "Freight exchange rate" })).toHaveValue("");
  });

  it("does not price a container's charge in a third currency at the container's rate", async () => {
    const { dialog } = await pick({ ...EURO, freight: "500", freightCurrencyCode: "GBP" }, (api) =>
      api.get(RATE, { rate: "1.3" })
    );
    expect(await dialog.findByText(/^1 GBP = 1.3 USD — freight/)).toBeInTheDocument();
  });
});

describe("A container that was partly received before", () => {
  const PARTIAL: OffloadContainer = {
    ...EURO,
    status: "PARTIALLY_RECEIVED",
    actualReceivedKg: "7500",
    fixedCostPerKgUsd: "1.234567",
    freight: "500",
  };

  async function openPartial(container: OffloadContainer) {
    const sent: OffloadPayload[] = [];
    const page = renderPage(
      <OffloadDialog
        open
        onOpenChange={() => undefined}
        availableContainers={[container]}
        factorySuppliers={SUPPLIERS}
        ledgerAccounts={[]}
        offloadMutation={{ isPending: false, mutate: (payload) => sent.push(payload) }}
        wrapAdminAction={(action) => action()}
        mixBatches={[]}
      />,
      { appMode: "factory", axe: FACTORY_AXE }
    );
    const dialog = within(screen.getByRole("dialog"));
    await page.user.click(dialog.getByRole("combobox", { name: "Select Container" }));
    await page.user.click(await screen.findByRole("option", { name: "MSKU4100 (10000 kg — Atlas Rags) [Partial]" }));
    return { page, dialog, sent };
  }

  it("offers only the remaining weight at the fixed cost, with every charge locked", async () => {
    const { page, dialog, sent } = await openPartial(PARTIAL);
    expect(dialog.getByRole("combobox", { name: "Select Container" })).toHaveTextContent("[Partial]");
    expect(dialog.getByText(/Declared:/)).toHaveTextContent("Declared: 10,000 kg");
    expect(dialog.getByText(/Remaining:/)).toHaveTextContent("Remaining: 2,500 kg");
    expect(dialog.getByText(/Value of This Receipt/)).toHaveTextContent("3,086.42 USD");
    expect(dialog.getByPlaceholderText("0.000")).toHaveValue("2500.000");
    expect(dialog.getByPlaceholderText("0.0000")).toBeDisabled();
    expect(dialog.queryAllByPlaceholderText("0.00")).toEqual([]);
    await page.user.click(dialog.getByRole("button", { name: "Confirm Offload" }));
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ receivedKg: "2500.000", freight: "0", otherCharges: "0", additionalCharges: [] });
    expect(sent[0].commission).toBeUndefined();
  });

  it("shows no receipt value while the fixed cost is unknown", async () => {
    const { dialog } = await openPartial({ ...PARTIAL, fixedCostPerKgUsd: null });
    expect(dialog.getByText(/Fixed Landed Cost/)).toHaveTextContent("— USD/kg");
    expect(dialog.getByText(/Value of This Receipt/)).toHaveTextContent(/—$/);
  });
});
