import React from "react";
import { screen, within } from "@testing-library/react";
import { renderPage } from "../pageHarness";
import { FactorySupplierCurrencyGroupCard } from "@/pages/factory/supplier-statement/FactorySupplierCurrencyGroupCard";
import { FactoryBrokerContainersCard } from "@/pages/factory/broker-visual-statement/FactoryBrokerContainersCard";

async function keepOnly(page: ReturnType<typeof renderPage>, testId: string, dialog: string, value: string) {
  await page.user.click(screen.getByTestId(testId));
  const picker = await screen.findByRole("dialog", { name: dialog });
  await page.user.click(within(picker).getByRole("button", { name: "Deselect all" }));
  await page.user.click(within(picker).getByRole("checkbox", { name: value }));
  await page.user.click(within(picker).getByRole("button", { name: "Apply", exact: true }));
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
    };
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
