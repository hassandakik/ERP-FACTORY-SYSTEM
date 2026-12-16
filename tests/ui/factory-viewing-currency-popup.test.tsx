import { screen, within, waitFor } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { CurrencyToggle } from "@/components/CurrencyToggle";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { MixBatchView } from "@/pages/factory/daybook/entry-views/MixBatchView";
import { ViewEntryTransactionDetailsSection } from "@/pages/factory/daybook/ViewEntryTransactionDetailsSection";
import { ViewEntryBaleStockSection } from "@/pages/factory/daybook/ViewEntryBaleStockSection";
import { groupBaleStockUsd } from "@/pages/factory/daybook/groupBaleStockUsd";
import { renderPage } from "./pageHarness";

const entry = {
  id: 1,
  companyId: 1,
  txDate: "2026-12-11",
  txType: "MIX_BATCH_CREATED",
  referenceId: 1,
  referenceTable: "factory_mix_batches",
  description: "Mix batch",
  metaJson: null,
  currencyCode: "USD",
  amountCurrency: "10",
  amountUsd: "10",
  fxRateToUsd: "1",
  createdAt: "2026-12-11T10:00:00Z",
  createdBy: null,
};

describe("Factory currency selection reaches portalled detail dialogs", () => {
  it.each([
    {
      currency: { base: "USD", display: "ZMW", rate: 20.8, selected: "USD" },
      expected: "K208.00",
      header: "Cost / kg (ZMW)",
    },
    {
      currency: { base: "CFA", display: "USD", rate: 600, selected: "USD" },
      expected: "CFA 6,000",
      header: "Cost / kg (CFA)",
    },
  ])("uses the selected local currency after switching: $expected", async ({ currency, expected, header }) => {
    const page = renderPage(
      <>
        <CurrencyToggle />
        <Dialog>
          <DialogTrigger>Open batch</DialogTrigger>
          <DialogContent>
            <MixBatchView
              entry={entry}
              mixBatchDetail={{ batchCode: "B1", totalWeightKg: "2", totalCost: "10", costPerKg: "5" }}
              mixBatchSources={[{ id: 1, supplierName: "Supplier", weightKg: "2", totalCost: "10", costPerKg: "5" }]}
              onClose={vi.fn()}
              onNavigate={vi.fn()}
              formatDisplayDate={(v) => v}
            />
          </DialogContent>
        </Dialog>
      </>,
      {
        currency,
        appMode: "factory",
        api: (api) =>
          api.put("/api/user-preferences", { preferredCurrency: currency.display === "ZMW" ? "ZMW" : "CFA" }),
      }
    );
    await page.user.click(screen.getByTestId("button-currency-toggle"));
    await page.user.click(screen.getByRole("button", { name: "Open batch" }));
    const popup = await screen.findByRole("dialog");
    await waitFor(() => expect(within(popup).getAllByText(expected).length).toBeGreaterThan(0));
    expect(within(popup).getByText(header)).toBeInTheDocument();
    expect(within(popup).getAllByText(/2 kg/).length).toBeGreaterThan(0);
  });

  it.each([
    {
      currency: { base: "USD", display: "ZMW", rate: 21.9, selected: "USD" },
      local: "ZMW",
      original: "2000",
      usd: "96.15",
      expected: "K2,000.00",
    },
    {
      currency: { base: "CFA", display: "USD", rate: 600, selected: "USD" },
      local: "CFA",
      original: "40000",
      usd: "66.12",
      expected: "CFA 40,000",
    },
  ])(
    "preserves posted native money in transaction pop-ups: $local",
    async ({ currency, local, original, usd, expected }) => {
      const page = renderPage(
        <Dialog defaultOpen>
          <DialogContent>
            <CurrencyToggle />
            <ViewEntryTransactionDetailsSection
              badgeVariant="default"
              badgeClass={undefined}
              entry={{
                ...entry,
                txType: "OTHER_CHARGE",
                currencyCode: local,
                amountCurrency: original,
                amountUsd: usd,
              }}
              formatDisplayDate={(v) => v}
              isBaleRemoval={false}
              bales={[]}
              hasBalesMeta={false}
              onClose={vi.fn()}
              onNavigate={vi.fn()}
            />
          </DialogContent>
        </Dialog>,
        {
          currency,
          appMode: "factory",
          api: (api) => api.put("/api/user-preferences", { preferredCurrency: local }),
        }
      );
      const popup = await screen.findByRole("dialog");
      expect(within(popup).getByTestId("factory-daybook-view-amount")).toHaveTextContent(usd);
      expect(within(popup).getByTestId("factory-daybook-original-amount")).toHaveTextContent(expected);
      await page.user.click(within(popup).getByTestId("button-currency-toggle"));
      await waitFor(() => expect(within(popup).getByTestId("factory-daybook-view-amount")).toHaveTextContent(expected));
      expect(within(popup).queryByTestId("factory-daybook-original-amount")).not.toBeInTheDocument();
    }
  );
});

describe("Bale stock production-price currency", () => {
  const bales = [
    { id: 1, ref: "B1", productName: "A", weightKg: "1", status: "IN_STOCK", productionPrice: "10" },
    { id: 2, ref: "B2", productName: "B", weightKg: "1", status: "IN_STOCK" },
  ];

  it("uses booked USD as the fallback, not native transaction money", () => {
    expect(groupBaleStockUsd(bales, "30")).toEqual([
      ["A", { count: 1, totalAmount: "10" }],
      ["B", { count: 1, totalAmount: "15" }],
    ]);
    expect(groupBaleStockUsd(bales, "")[1][1].totalAmount).toBeNull();
  });

  it("hides catalogue production prices while preserving the original posted amount", async () => {
    const page = renderPage(
      <Dialog defaultOpen>
        <DialogContent>
          <CurrencyToggle />
          <ViewEntryBaleStockSection
            badgeVariant="default"
            badgeClass={undefined}
            entry={{
              ...entry,
              txType: "BALE_STOCK_ENTRY",
              currencyCode: "ZMW",
              amountCurrency: "500",
              amountUsd: "30",
            }}
            bales={bales}
            formatDisplayDate={(v) => v}
          />
        </DialogContent>
      </Dialog>,
      {
        currency: { base: "USD", display: "ZMW", rate: 20, selected: "USD" },
        appMode: "factory",
        api: (api) => api.put("/api/user-preferences", { preferredCurrency: "ZMW" }),
      }
    );
    const popup = await screen.findByRole("dialog");
    expect(within(popup).queryByText("$10.00")).not.toBeInTheDocument();
    expect(within(popup).queryByText("$15.00")).not.toBeInTheDocument();
    await page.user.click(within(popup).getByTestId("button-currency-toggle"));
    await waitFor(() => expect(within(popup).getByTestId("factory-daybook-view-amount")).toHaveTextContent("K500.00"));
    expect(within(popup).queryByText("K200.00")).not.toBeInTheDocument();
    expect(within(popup).queryByText("K300.00")).not.toBeInTheDocument();
    expect(within(popup).getByTestId("factory-daybook-view-amount")).toHaveTextContent("K500.00");
  });
});
