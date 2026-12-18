import { render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PropertyRentalGuaranteeCell } from "./PropertyRentalGuaranteeCell";
import type { Unit } from "./property-rental/types";

const state = vi.hoisted(() => ({
  baseCurrency: "CFA",
  displayCurrency: "USD",
  selectedCurrency: "USD",
  exchangeRate: 623,
  hasExchangeRate: true,
}));

beforeEach(async () => {
  const CurrencyContext = await import("@/contexts/CurrencyContext");
  vi.spyOn(CurrencyContext, "useCurrencyContext").mockImplementation(vi.fn().mockImplementation(() => state));
});

it("keeps the paid badge while switching the guarantee between USD and CFA", () => {
  const unit = {
    guaranteeRemaining: 620000,
    contract: {
      currency: "CFA",
      guaranteeAmount: "620000.00",
      guaranteePostedAmount: "620000.00",
      guaranteePostedToStatement: true,
    },
  } as Unit;
  const row = () => (
    <table>
      <tbody>
        <tr>
          <PropertyRentalGuaranteeCell u={unit} isPropertiesRental={false} />
        </tr>
      </tbody>
    </table>
  );
  const { container, rerender } = render(row());
  expect(container.textContent).toBe("Paid · $995.18");
  state.selectedCurrency = "CFA";
  rerender(row());
  expect(container.textContent).toBe("Paid · CFA 620,000");
  state.selectedCurrency = "USD";
  rerender(row());
  expect(container.textContent).toBe("Paid · $995.18");
  expect(unit.guaranteeRemaining).toBe(620000);
});

afterEach(() => {
  vi.restoreAllMocks();
});
