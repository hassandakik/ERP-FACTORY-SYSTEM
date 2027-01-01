/** Net Profit Report: the figures on top, both sides of the result, and the accounts behind each line. */
import { screen, within } from "@testing-library/react";
import NetProfitReport from "@/pages/net-profit-report/NetProfitReport";
import { renderPage } from "./pageHarness";

const account = (name: string, debit: number, credit: number) => ({ name, debit, credit, balance: debit || credit });
const pane = (total: number, accounts: ReturnType<typeof account>[] = []) => ({ total, accounts });

function openReport(netProfit: number) {
  return renderPage(<NetProfitReport />, {
    route: "/net-profit-report",
    api: (api) =>
      api.get("/api/reports/net-profit-statement", {
        companyId: 1,
        netProfit,
        leftPane: {
          openingStock: { value: 500 },
          purchaseAccounts: pane(300, [account("Rag Supplier", 300, 0), account("Unused", 0, 0)]),
          directExpenses: pane(100),
          indirectExpenses: pane(200),
        },
        rightPane: {
          salesAccounts: pane(1000),
          closingStock: { value: 400 },
          directIncomes: pane(0),
          indirectIncomes: pane(0),
        },
      }),
  });
}

describe("Net Profit Report", () => {
  it("shows revenue, expenses and the profit as a share of revenue", async () => {
    openReport(300);
    expect(await screen.findByTestId("card-stat-total-revenue")).toHaveTextContent("1,000");
    expect(screen.getByTestId("card-stat-total-expenses")).toHaveTextContent("600");
    expect(screen.getByTestId("card-stat-net-profit")).toHaveTextContent("30% of revenue");
    expect(screen.getByRole("heading", { name: "Income" }).parentElement).toHaveTextContent("1,400");
    expect(screen.getByRole("heading", { name: "Expenses" }).parentElement).toHaveTextContent("1,100");
  });

  it("calls a negative result a loss", async () => {
    openReport(-50);
    expect(await screen.findByTestId("card-stat-net-loss")).toHaveTextContent("-");
    expect(screen.queryByTestId("card-stat-net-profit")).toBeNull();
  });

  it("lists the accounts that moved when a line is pressed, and hides them again", async () => {
    const page = openReport(300);
    const purchases = await screen.findByTestId("toggle-section-purchases");
    expect(purchases).toHaveAttribute("aria-expanded", "false");
    await page.user.click(purchases);
    const accounts = screen.getByRole("table", { name: "Purchases" });
    expect(within(accounts).getByText("Rag Supplier")).toBeInTheDocument();
    expect(within(accounts).queryByText("Unused")).toBeNull();
    await page.user.click(screen.getByTestId("toggle-section-purchases"));
    expect(screen.queryByText("Rag Supplier")).toBeNull();
  });
});
