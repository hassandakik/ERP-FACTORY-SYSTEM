/**
 * Party directories: the ERP customer directory filters Customer after search;
 * an opened customer's statement filters Date, Type and Description while each
 * line keeps its running balance and the footers keep the whole statement.
 * Factory Contacts reads every page and filters Name, Role and Notes before the
 * client pages; a list cut at the page cap gets no rules.
 */
import React from "react";
import { screen, within } from "@testing-library/react";
import { renderPage } from "./pageHarness";
import Customers from "@/pages/parties-hub/Customers";
import { CompanyCustomersDialogSection } from "@/pages/parties-hub/CompanyCustomersDialogSection";
import FactoryContacts from "@/pages/factory/contacts/FactoryContacts";
import { CUSTOMERS, openCustomers } from "./factory/invoices/customersPage";

type DialogProps = React.ComponentProps<typeof CompanyCustomersDialogSection>;

async function keepOnly(page: ReturnType<typeof renderPage>, testId: string, dialog: string, value: string) {
  await page.user.click(await screen.findByTestId(testId));
  const filter = await screen.findByRole("dialog", { name: dialog });
  await page.user.click(within(filter).getByRole("button", { name: "Deselect all" }));
  await page.user.click(within(filter).getByRole("checkbox", { name: value }));
  await page.user.click(within(filter).getByRole("button", { name: "Apply" }));
}

const customer = (id: number, legalName: string, balance: number) => ({
  id,
  companyId: 1,
  legalName,
  phone: null,
  openingBalance: "0",
  openingBalanceSide: "Dr",
  balance,
  balanceSide: "Dr",
});

it("filters the customer directory by customer", async () => {
  const page = renderPage(<Customers />, {
    route: "/parties?tab=customers",
    api: (api) => api.get("/api/customers/stats", [customer(1, "Acme", 50), customer(2, "Beta", 20)]),
  });
  await screen.findByText("Beta");
  await keepOnly(page, "customers-desktop-customer", "Customer column filter", "Acme");
  expect(screen.getByText("Acme")).toBeInTheDocument();
  expect(screen.queryByText("Beta")).toBeNull();
  expect(screen.getByTestId("customers-filtered")).toHaveTextContent(/1.*2/);
});

it("filters a customer statement by type and keeps balances and footers", async () => {
  const txns = [
    {
      entryId: 1,
      voucherDate: "2026-10-01",
      voucherType: "Sales",
      narration: "Invoice 1",
      debitAmount: "100",
      creditAmount: "0",
    },
    {
      entryId: 2,
      voucherDate: "2026-10-05",
      voucherType: "Receipt",
      narration: "Paid",
      debitAmount: "0",
      creditAmount: "40",
    },
    {
      entryId: 3,
      voucherDate: "2026-10-09",
      voucherType: "Sales",
      narration: "Invoice 2",
      debitAmount: "30",
      creditAmount: "0",
    },
  ];
  const page = renderPage(
    <CompanyCustomersDialogSection
      formatHistoricalBaseAmount={(amount: string | number | null | undefined) => `$${amount}`}
      ledgerTxns={txns}
      retailHistory={undefined}
      retailHistoryError={false}
      retailHistoryLoading={false}
      selectedCompany={{ id: 1, companyType: "erp" } as DialogProps["selectedCompany"]}
      setStatementCustomer={() => undefined}
      statementCustomer={customer(1, "Acme", 90) as DialogProps["statementCustomer"]}
      txnsLoading={false}
    />,
    { route: "/parties?tab=customers" }
  );
  await keepOnly(page, "customer-statement-desktop-type", "Type column filter", "Sales");
  expect(screen.queryByText("Paid")).toBeNull();
  expect(screen.getByText("Invoice 2").closest("tr")).toHaveTextContent("$90");
  expect(screen.getByText("Invoice 1").closest("tr")).toHaveTextContent("$100");
  expect(screen.getByText("$130")).toBeInTheDocument();
  expect(screen.getByText("$40")).toBeInTheDocument();
});

const contact = (id: number, name: string, role: string) => ({ id, name, role, notes: "", numbers: [] });

it("filters complete Factory contacts by role", async () => {
  const page = renderPage(<FactoryContacts />, {
    route: "/factory/contacts",
    appMode: "factory",
    api: (api) =>
      api.get("/api/factory/contacts", (request) =>
        request.query.get("page") === "1"
          ? { items: [contact(1, "Amina", "Agent")], hasMore: true }
          : { items: [contact(2, "Bilal", "Driver")], hasMore: false }
      ),
  });
  await screen.findByText("Bilal");
  await keepOnly(page, "factory-contacts-desktop-role", "Role column filter", "Driver");
  expect(screen.queryByText("Amina")).toBeNull();
  expect(screen.getByText("Bilal")).toBeInTheDocument();
});

it("lists Factory contacts cut at the page cap without rules", async () => {
  renderPage(<FactoryContacts />, {
    route: "/factory/contacts",
    appMode: "factory",
    api: (api) =>
      api.get("/api/factory/contacts", (request) => {
        const page = Number(request.query.get("page"));
        return { items: [contact(page, `Contact ${page}`, "Agent")], hasMore: true };
      }),
  });
  await screen.findByText("Contact 1");
  expect(screen.queryByTestId("factory-contacts-filters")).toBeNull();
});

it("filters the complete Factory customer list by name and keeps the company totals", async () => {
  const page = openCustomers({
    customers: (api) =>
      api.get("/api/factory/customers", (request) =>
        request.query.get("page") === "1"
          ? { items: CUSTOMERS.slice(0, 2), hasMore: true }
          : { items: CUSTOMERS.slice(2), hasMore: false }
      ),
  });
  await screen.findByTestId("row-customer-4");
  const debit = screen.getByTestId("metric-customers-debit").textContent;
  await keepOnly(page, "factory-customers-desktop-name", "Name column filter", "Delta Wholesale");
  expect(screen.queryByTestId("row-customer-1")).toBeNull();
  expect(screen.getByTestId("row-customer-4")).toBeInTheDocument();
  expect(screen.getByTestId("metric-customers-debit").textContent).toBe(debit);
  expect(screen.getByTestId("metric-customers-total")).toHaveTextContent("4");
});
