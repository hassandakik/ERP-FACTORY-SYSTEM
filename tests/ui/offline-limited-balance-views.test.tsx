import React from "react";
import { render, screen } from "@testing-library/react";
import { OfflineAccountsDirectory, OfflinePartiesDirectory } from "@/pages/accounts/OfflineBusinessDirectories";
import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";

const read = (page: string, label: string, body: unknown): SavedStockQueryRead => ({
  page,
  label,
  body: JSON.stringify(body),
  cachedAt: 100,
  expiresAt: 1000,
  variants: [],
});

it("renders minimized saved account balances and keeps statements unavailable", () => {
  render(
    <OfflineAccountsDirectory
      companyId={7}
      now={200}
      reads={[
        read("/accounts", "/api/offline-reports/account-balances", {
          basisVersion: "offline-account-balances-book-v1",
          companyId: 7,
          complete: true,
          rows: [{ accountId: 1, code: "CASH", name: "Cash", balance: "25", balanceSide: "Dr" }],
          asOfDate: "2026-12-14",
          allPosted: true,
        }),
      ]}
    />
  );
  expect(screen.getByText("25.00")).toBeInTheDocument();
  expect(screen.getByText(/statements, vouchers, exports, and edits require a connection/i)).toBeInTheDocument();
});

it("renders separate supplier and customer balance captures", () => {
  render(
    <OfflinePartiesDirectory
      companyId={7}
      now={200}
      reads={[
        read("/parties", "/api/offline-reports/supplier-balances", {
          basisVersion: "offline-supplier-balances-v1",
          companyId: 7,
          complete: true,
          rows: [{ id: 2, code: "S2", legalName: "Supplier", balance: -40, balanceSide: "Cr" }],
        }),
        read("/parties", "/api/offline-reports/customer-balances", {
          basisVersion: "offline-customer-balances-v1",
          companyId: 7,
          complete: true,
          rows: [{ id: 3, code: "C3", legalName: "Customer", balance: 15, balanceSide: "Dr" }],
        }),
      ]}
    />
  );
  expect(screen.getByText("Supplier")).toBeInTheDocument();
  expect(screen.getByText("40.00")).toBeInTheDocument();
  expect(screen.getByText("Customer")).toBeInTheDocument();
  expect(screen.getByText("15.00")).toBeInTheDocument();
});
