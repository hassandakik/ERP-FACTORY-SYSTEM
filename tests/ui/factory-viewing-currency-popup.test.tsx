import { screen, within, waitFor } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { CurrencyToggle } from "@/components/CurrencyToggle";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { MixBatchView } from "@/pages/factory/daybook/entry-views/MixBatchView";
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
});
