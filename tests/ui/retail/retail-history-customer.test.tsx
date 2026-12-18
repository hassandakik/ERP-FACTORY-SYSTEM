import { formatDate } from "@/lib/format/dates";
/**
 * Retail customer history: find a customer by name, see what they spent and
 * were refunded, their returns and exchanges, and their sales — and clear them.
 */
import { screen, waitFor } from "@testing-library/react";
import { CUSTOMERS_URL, CUSTOMER_HISTORY, openHistory, searches } from "./retail-history-page";

const mocks = vi.hoisted(() => ({
  downloadFromUrl: vi.fn<(url: string, options?: { fileName: string }) => Promise<undefined>>(async () => undefined),
}));
vi.mock("@/lib/exportFile", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/exportFile")>()),
  downloadFromUrl: mocks.downloadFromUrl,
}));

describe("Retail sales history — customer", () => {
  it("finds a customer and shows their spend, refunds, returns, exchanges and sales", async () => {
    const page = openHistory();
    await page.user.type(await screen.findByTestId("retail-history-customer-search"), "Am");
    await page.user.click(await screen.findByRole("button", { name: /Amina Diallo/ }));
    expect(page.api.callsTo("GET", CUSTOMERS_URL).at(-1)?.query.get("search")).toBe("Am");
    expect(page.api.callsTo("GET", CUSTOMERS_URL).at(-1)?.query.get("limit")).toBe("10");

    expect(await screen.findByText("C-009 · +221 77 000 0000")).toBeInTheDocument();
    expect(screen.getByText("Purchases").parentElement).toHaveTextContent("Purchases4");
    expect(screen.getByText("Total spent").parentElement).toHaveTextContent("Total spent1,234.50");
    expect(screen.getByText("Refunded").parentElement).toHaveTextContent("Refunded23.00");
    expect(screen.getByText("Last purchase").parentElement).toHaveTextContent(
      `Last purchase${formatDate("2026-11-30T15:00:00Z")}`
    );
    expect(screen.getByText("Sale #1001 · 1 item(s)").parentElement).toHaveTextContent("-23.00");
    expect(screen.getByText("Sale #990 → #1001").parentElement).toHaveTextContent("15.75");
    expect(page.api.callsTo("GET", `${CUSTOMERS_URL}/:id/history`)[0].path).toBe(`${CUSTOMERS_URL}/9/history`);

    await waitFor(() =>
      expect(searches(page)).toEqual([
        {
          customerId: "9",
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
          page: "1",
          pageSize: "25",
        },
      ])
    );
    expect(await screen.findAllByTestId("retail-history-sale")).toHaveLength(2);

    await page.user.click(screen.getByTestId("retail-history-export"));
    await waitFor(() => expect(mocks.downloadFromUrl).toHaveBeenCalledTimes(1));
    expect(mocks.downloadFromUrl.mock.calls[0][0]).toBe(
      `/api/pos/retail/sales/export.csv?${new URLSearchParams({
        customerId: "9",
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
      })}`
    );
    expect(page.writes()).toEqual([]);
  });

  it("shows a customer without returns, exchanges or purchases yet, and clears back to the search", async () => {
    const page = openHistory({
      api: (api) =>
        api.get(`${CUSTOMERS_URL}/:id/history`, {
          ...CUSTOMER_HISTORY,
          returns: [],
          exchanges: [],
          summary: { saleCount: 0, totalSpent: 0, totalRefunded: 0, lastPurchaseAt: null },
        }),
    });
    await page.user.type(await screen.findByTestId("retail-history-customer-search"), "Amina");
    await page.user.click(await screen.findByRole("button", { name: /Amina Diallo/ }));
    expect(await screen.findByText("Last purchase")).toBeInTheDocument();
    expect(screen.getByText("Last purchase").parentElement).toHaveTextContent("Last purchase—");
    expect(screen.queryByText("Returns")).toBeNull();
    expect(screen.queryByText("Exchanges")).toBeNull();

    await page.user.click(screen.getByRole("button", { name: "Clear" }));
    expect(await screen.findByTestId("retail-history-customer-search")).toBeInTheDocument();
    expect(screen.queryByText("Purchases")).toBeNull();
  });

  it("does not look customers up until two characters are typed", async () => {
    const page = openHistory();
    await page.user.type(await screen.findByTestId("retail-history-customer-search"), "A");
    expect(page.api.callsTo("GET", CUSTOMERS_URL)).toEqual([]);
  });
});
