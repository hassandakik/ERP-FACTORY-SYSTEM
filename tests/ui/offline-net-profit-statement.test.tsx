import { render, screen } from "@testing-library/react";
import { OfflineNetProfitStatement } from "@/pages/OfflineNetProfitStatement";
import { sanitizeOfflineSnapshotBody } from "@/lib/offline/sanitizeOfflineSnapshot";

const statement = {
  basisVersion: "net-profit-statement-canonical-v1",
  companyId: 7,
  currency: "USD",
  startDate: "2026-11-01",
  endDate: "2026-11-30",
  capturedAt: "2026-12-11T12:00:00.000Z",
  netPosition: 9,
  leftPane: {
    openingStock: { value: 10 },
    purchaseAccounts: {
      total: 20,
      count: 1,
      accounts: [{ id: 1, name: "Purchases", debit: 20, credit: 0, balance: 20, secret: "drop" }],
    },
    directExpenses: { total: 5, count: 0, accounts: [] },
    tradingTotal: 35,
    grossProfit: 60,
    indirectExpenses: { total: 5, count: 0, accounts: [] },
    netProfit: 60,
  },
  rightPane: {
    salesAccounts: { total: 100 },
    directIncomes: { total: 0, count: 0, accounts: [] },
    closingStock: { value: 0 },
    tradingTotal: 100,
    grossProfitBf: 60,
    indirectIncomes: { total: 0, count: 0, accounts: [] },
    total: 100,
  },
  rawVouchers: [{ description: "must not persist" }],
};

it("minimizes and renders one exact company statement", () => {
  const body = sanitizeOfflineSnapshotBody(
    "/api/reports/net-profit-statement?startDate=2026-11-01&endDate=2026-11-30",
    JSON.stringify(statement),
    7
  );
  expect(body).not.toMatch(/rawVouchers|must not persist|secret/);
  render(
    <OfflineNetProfitStatement
      companyId={7}
      now={1000}
      reads={[
        {
          label: "/api/reports/net-profit-statement?startDate=2026-11-01&endDate=2026-11-30",
          body,
          cachedAt: 900,
          expiresAt: 2000,
        },
      ]}
    />
  );
  expect(screen.getByText("$60.00")).toBeInTheDocument();
  expect(screen.getByText(/2026-11-01/)).toBeInTheDocument();
});

it("rejects another company's statement and unknown query dimensions", () => {
  expect(() => sanitizeOfflineSnapshotBody("/api/reports/net-profit-statement", JSON.stringify(statement), 8)).toThrow(
    "OFFLINE_NET_PROFIT_SHAPE"
  );
  expect(() =>
    sanitizeOfflineSnapshotBody("/api/reports/net-profit-statement?companyId=7", JSON.stringify(statement), 7)
  ).toThrow("OFFLINE_NET_PROFIT_SCOPE");
});
