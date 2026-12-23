/** The broker statement: containers and payments in their own currencies, the balance left and the Excel copy. */
import { describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { DEFAULT_EXCEL_APPEARANCE_SETTINGS } from "@shared/universal-excel/appearanceSettings";
import FactoryBrokerVisualStatement from "@/pages/factory/broker-visual-statement/FactoryBrokerVisualStatement";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";
import { captureDownloads, workbookRows } from "../downloads";

const SUPPLIERS = "/api/factory/suppliers";
const STATEMENT = `${SUPPLIERS}/1/broker-visual-statement`;
const container = (id: number, extra: object = {}) => ({
  id,
  supplierName: "Mill",
  containerNumber: `C-${id}`,
  arrivalDate: "2026-02-01",
  ratePerKg: 2,
  weight: 100,
  goodsAmount: 200,
  goodsCurrency: "EUR",
  freightAmount: 30,
  freightCurrency: "USD",
  commissionAmount: 5,
  commissionCurrency: "EUR",
  ...extra,
});
const payment = (id: number, extra: object = {}) => ({
  id,
  date: "2026-02-10",
  type: "payment",
  supplierName: "Mill",
  fromCurrency: "EUR",
  fromAmount: 50,
  fxRate: 1.1,
  usdAmount: 55,
  notes: "Bank",
  ...extra,
});
const FULL = {
  broker: { name: "Karim" },
  containers: [
    container(1),
    container(2, { arrivalDate: null, ratePerKg: 0, weight: 0, freightAmount: 0, commissionCurrency: "GBP" }),
    container(3, { goodsCurrency: "AUD", commissionAmount: 0 }),
  ],
  payments: [
    payment(1),
    payment(2, { type: "fx_out", fromCurrency: "USD", fromAmount: 60, fxRate: null, usdAmount: 60, notes: null }),
    payment(3, {
      type: "refund",
      date: null,
      fromCurrency: "AUD",
      fromAmount: -20,
      usdAmount: -200,
      supplierName: null,
    }),
  ],
};
const open = (options: RenderPageOptions = {}) =>
  renderPage(<FactoryBrokerVisualStatement />, {
    appMode: "factory",
    ...options,
    api: (api) => {
      api
        .get(SUPPLIERS, [
          { id: 1, name: "Karim", parentId: null },
          { id: 2, name: "Mill", parentId: 1 },
          { id: 3, name: "Alone" },
        ])
        .get(STATEMENT, FULL)
        .get("/api/excel-export/appearance", {
          appearance: DEFAULT_EXCEL_APPEARANCE_SETTINGS,
          companyName: "Factory",
        });
      options.api?.(api);
    },
  });
async function pickBroker(page: ReturnType<typeof open>) {
  await waitFor(() => expect(screen.getByRole("combobox", { name: "Broker" })).toBeEnabled());
  await page.user.click(screen.getByRole("combobox", { name: "Broker" }));
  expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual(["Karim"]);
  await page.user.click(screen.getByRole("option", { name: "Karim" }));
}
const row = (label: string) => screen.getByText(label).closest("tr");

describe("Broker statement", () => {
  it("keeps every currency apart and the sign of money that came back", async () => {
    const page = open();
    expect(await screen.findByText("Select a broker to view the statement.")).toBeInTheDocument();
    await pickBroker(page);
    expect(await screen.findByTestId("row-container-2")).toHaveTextContent("Mill");
    expect(row("Total Credit (owed to broker)")).toHaveTextContent("€405A$200$60GBP 5");
    expect(row("Operations (payments made)")).toHaveTextContent("€50−A$20$60—");
    expect(row("Remaining Balance")).toHaveTextContent("€355A$220—GBP 5");
    expect(screen.getByTestId("row-payment-3")).toHaveTextContent("refund");
    expect(screen.getByTestId("row-payment-3")).toHaveTextContent("−A$20");
    expect(row("TOTAL PAID")).toHaveTextContent("−A$20");
    expect(row("TOTAL PAID")).toHaveTextContent("−85");
  });

  it("reads the chosen dates and clears them", async () => {
    const page = open({
      api: (api) =>
        api.get(STATEMENT, ({ query }) => (query.get("from") ? { broker: null, containers: [], payments: [] } : FULL)),
    });
    await pickBroker(page);
    await screen.findByTestId("row-container-1");
    fireEvent.change(screen.getByLabelText("From date"), { target: { value: "2026-03-01" } });
    fireEvent.change(screen.getByLabelText("To date"), { target: { value: "2026-03-31" } });
    expect(
      await screen.findByText(/No containers found for this broker in the selected date range/)
    ).toBeInTheDocument();
    expect(await screen.findByText("No payments recorded.")).toBeInTheDocument();
    expect(Object.fromEntries(page.api.callsTo("GET", STATEMENT).at(-1)?.query ?? [])).toEqual({
      from: "2026-03-01",
      to: "2026-03-31",
    });
    await page.user.click(screen.getByTestId("button-clear-dates"));
    expect(await screen.findByTestId("row-container-1")).toBeInTheDocument();
  });

  it("saves both tables to Excel with the same totals", async () => {
    const saved = captureDownloads();
    const page = open();
    await pickBroker(page);
    await page.user.click(await screen.findByTestId("button-export-broker-statement"));
    await page.user.click((await screen.findAllByRole("menuitem", { name: /Excel/ }))[0]);
    await waitFor(() => expect(saved).toHaveLength(1), { timeout: 15_000 });
    const rows = await workbookRows(saved[0]);
    const text = rows.map((cells) => cells.join("|"));
    expect(text.find((line) => line.startsWith("TOTAL — 3"))).toContain("400");
    expect(text.find((line) => line.startsWith("TOTAL PAID"))).toContain("€50 / $60 / −A$20");
    expect(text.some((line) => line.includes("FX Out"))).toBe(true);
  }, 60_000);

  it("offers a retry when the suppliers or the statement cannot be loaded", async () => {
    let suppliers: object = respond(500, {});
    let statement: object = respond(500, {});
    const page = open({ api: (api) => api.get(SUPPLIERS, () => suppliers).get(STATEMENT, () => statement) });
    const retry = await screen.findByRole("button", { name: "Try again" }, { timeout: 5000 });
    expect(screen.queryByText("Select a broker to view the statement.")).toBeNull();
    suppliers = [
      { id: 1, name: "Karim" },
      { id: 2, name: "Mill", parentId: 1 },
    ];
    await page.user.click(retry);
    await pickBroker(page);
    const again = await screen.findByRole("button", { name: "Try again" }, { timeout: 5000 });
    statement = FULL;
    await page.user.click(again);
    expect(await screen.findByTestId("row-container-1")).toBeInTheDocument();
  });
});
