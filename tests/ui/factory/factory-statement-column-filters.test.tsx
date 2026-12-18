import React from "react";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { renderPage } from "../pageHarness";
import { FactorySupplierCurrencyGroupCard } from "@/pages/factory/supplier-statement/FactorySupplierCurrencyGroupCard";
import { FactoryBrokerContainersCard } from "@/pages/factory/broker-visual-statement/FactoryBrokerContainersCard";
import { FactoryBrokerPaymentsCard } from "@/pages/factory/broker-visual-statement/FactoryBrokerPaymentsCard";
import FactorySupplierStatement from "@/pages/factory/supplier-statement/FactorySupplierStatement";

async function keepOnly(page: ReturnType<typeof renderPage>, testId: string, dialog: string, value: string) {
  await page.user.click(screen.getByTestId(testId));
  const picker = await screen.findByRole("dialog", { name: dialog });
  await page.user.click(within(picker).getByRole("button", { name: "Deselect all" }));
  await page.user.click(within(picker).getByRole("checkbox", { name: value }));
  await page.user.click(within(picker).getByRole("button", { name: "Apply" }));
}

describe("Factory supplier and broker statement column rules", () => {
  it("filters a complete currency pool while retaining the server statement totals", async () => {
    const group = {
      currencyCode: "EUR",
      containers: [
        {
          id: 1,
          containerNumber: "OTW-1",
          date: "2026-01-01",
          origin: "Italy",
          status: "OTW",
          actualReceivedKg: null,
          totalKg: "100",
          ratePerKg: "2",
          value: "200",
          finalPayableAmount: null,
          totalCommission: "0",
        },
        {
          id: 2,
          containerNumber: "OFF-2",
          date: "2026-02-01",
          origin: "France",
          status: "OFFLOADED",
          actualReceivedKg: "80",
          totalKg: "90",
          ratePerKg: "3",
          value: "240",
          finalPayableAmount: "250",
          totalCommission: "5",
        },
      ],
      totalKg: "180",
      totalValue: "440",
      totalCommission: "5",
      remainingCommission: "0",
      totalDirectCommission: "5",
      totalPaid: "100",
      netPayable: "335",
      totalOwed: "445",
      // The card reads only the container columns above.
    } as React.ComponentProps<typeof FactorySupplierCurrencyGroupCard>["group"];
    const page = renderPage(
      <FactorySupplierCurrencyGroupCard
        group={group}
        formatDisplayDate={(date) => String(date)}
        groupTotalValue={440}
        groupCommission={5}
        groupNetToSupplier={435}
        groupPaid={100}
        groupOutstanding={335}
        filterScope="1:7"
      />,
      { appMode: "factory" }
    );

    expect(screen.getByTestId("factory-supplier-EUR-mobile-status")).toBeInTheDocument();

    await keepOnly(page, "factory-supplier-EUR-desktop-status", "Status column filter", "OTW");
    expect(screen.getByTestId("row-container-1")).toBeInTheDocument();
    expect(screen.queryByTestId("row-container-2")).toBeNull();
    expect(screen.getByTestId("text-group-total-EUR")).toHaveTextContent("335 EUR");
  });

  it("filters broker containers across the full date-window response without recomputing currency totals", async () => {
    const statement = {
      broker: { name: "Broker One" },
      payments: [],
      containers: [
        {
          id: 11,
          supplierName: "Alpha",
          containerNumber: "A-11",
          arrivalDate: "2026-01-01",
          ratePerKg: 2,
          weight: 100,
          goodsAmount: 200,
          goodsCurrency: "EUR",
          freightAmount: 10,
          freightCurrency: "EUR",
          commissionAmount: 5,
          commissionCurrency: "USD",
        },
        {
          id: 12,
          supplierName: "Beta",
          containerNumber: "B-12",
          arrivalDate: "2026-02-01",
          ratePerKg: 3,
          weight: 50,
          goodsAmount: 150,
          goodsCurrency: "EUR",
          freightAmount: 0,
          freightCurrency: "EUR",
          commissionAmount: 0,
          commissionCurrency: "USD",
        },
      ],
    };
    const page = renderPage(
      <FactoryBrokerContainersCard
        statement={statement}
        from="2026-01-01"
        to="2026-12-31"
        allCurrencies={["EUR", "USD"]}
        formatDisplayDate={(date) => String(date)}
        containerTotals={{
          EUR: { goods: 350, freight: 10, commission: 0 },
          USD: { goods: 0, freight: 0, commission: 5 },
        }}
        filterScope="broker-4"
      />,
      { appMode: "factory" }
    );

    expect(screen.getByTestId("factory-broker-containers-mobile-supplier")).toBeInTheDocument();

    await keepOnly(page, "factory-broker-containers-desktop-supplier", "Supplier column filter", "Beta");
    expect(screen.queryByTestId("row-container-11")).toBeNull();
    expect(screen.getByTestId("row-container-12")).toBeInTheDocument();
    const totalRow = screen.getByText("TOTAL — 2 containers").closest("tr");
    expect(totalRow).toHaveTextContent("350");
  });
});

describe("Factory broker payments and conversions", () => {
  it("filters payments by currency without offering amounts and keeps TOTAL PAID on the full window", async () => {
    const payments = [
      {
        id: 1,
        date: "2026-02-01",
        type: "payment",
        supplierName: "Alpha",
        fromCurrency: "USD",
        fromAmount: 100,
        usdAmount: 100,
      },
      {
        id: 2,
        date: "2026-02-02",
        type: "fx_in",
        supplierName: "Beta",
        fromCurrency: "EUR",
        fromAmount: 50,
        fxRate: 0.9,
        usdAmount: 55,
      },
    ];
    const page = renderPage(
      <FactoryBrokerPaymentsCard
        payments={payments}
        paymentTotals={{ USD: 100, EUR: 50 }}
        formatDisplayDate={(date) => date}
        filterScope="broker-4:2026-01-01:2026-12-31"
      />,
      { appMode: "factory" }
    );
    expect(screen.queryByTestId("factory-broker-payments-desktop-usdAmount")).toBeNull();
    expect(screen.queryByTestId("factory-broker-payments-desktop-fromAmount")).toBeNull();

    await keepOnly(page, "factory-broker-payments-desktop-currency", "Currency column filter", "EUR");
    expect(screen.queryByTestId("row-payment-1")).toBeNull();
    expect(screen.getByTestId("row-payment-2")).toBeInTheDocument();
    expect(screen.getByTestId("factory-broker-payments-filtered")).toHaveTextContent("Showing 1 of 2 payments");
    // TOTAL PAID still covers both payments in the statement window.
    expect(screen.getByText("TOTAL PAID").closest("tr")).toHaveTextContent("TOTAL PAID$100€50155");
    expect(page.writes()).toEqual([]);
  });
});

describe("Factory supplier statement Commission Earned table", () => {
  it("filters broker containers by currency and keeps the server commission total", async () => {
    const page = renderPage(<FactorySupplierStatement />, {
      company: { id: 1, companyType: "factory" },
      appMode: "factory",
      route: "/factory/intelligence/supplier-hub?section=statement",
      api: (api) =>
        api
          .get("/api/user/companies", [
            { id: 1, name: "Factory A", companyType: "factory" },
            { id: 2, name: "Factory B", companyType: "factory" },
          ])
          .get("/api/factory/suppliers", [{ id: 9, name: "Broker Nine" }])
          .get("/api/factory/suppliers/9/statement", {
            currencyGroups: [],
            summary: { totalBrokerCommission: "150" },
            brokerContainers: [
              {
                id: 1,
                containerNumber: "BRK-1",
                supplierName: "Mill A",
                arrivalDate: "2026-03-01",
                status: "OFFLOADED",
                commissionAmount: "100",
                commissionCurrencyCode: "USD",
              },
              {
                id: 2,
                containerNumber: "BRK-2",
                supplierName: "Mill B",
                arrivalDate: "2026-04-01",
                status: "OTW",
                commissionAmount: "50",
                commissionCurrencyCode: "EUR",
              },
            ],
          }),
    });
    fireEvent.keyDown(await screen.findByTestId("select-company"), { key: "Enter" });
    await page.user.click(await screen.findByRole("option", { name: "Factory A" }));
    await waitFor(() => expect(screen.getByTestId("select-supplier")).toBeEnabled());
    fireEvent.keyDown(screen.getByTestId("select-supplier"), { key: "Enter" });
    await page.user.click(await screen.findByRole("option", { name: "Broker Nine" }));
    await screen.findByTestId("row-broker-container-2");

    await keepOnly(page, "factory-broker-commission-desktop-currency", "Currency column filter", "EUR");
    expect(screen.queryByTestId("row-broker-container-1")).toBeNull();
    expect(screen.getByTestId("row-broker-container-2")).toBeInTheDocument();
    expect(screen.getByTestId("text-broker-commission-total")).toHaveTextContent("150");
    expect(within(screen.getByTestId("factory-broker-commission-filters")).queryByText("Commission Earned")).toBeNull();
  });
});
