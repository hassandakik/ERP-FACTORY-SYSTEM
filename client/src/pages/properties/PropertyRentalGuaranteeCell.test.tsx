import { render } from "@testing-library/react";
import type { ContextType } from "react";
import { expect, it } from "vitest";
import { CurrencyContext } from "@/contexts/CurrencyContextValueProvider";
import { PropertyRentalGuaranteeCell } from "./PropertyRentalGuaranteeCell";
import type { Unit } from "./property-rental/types";

type CurrencyValue = NonNullable<ContextType<typeof CurrencyContext>>;
// The cell reads only the currency state; the formatting helpers are never called.
const unused = (): never => {
  throw new Error("not used by the guarantee cell");
};
const state: CurrencyValue = {
  baseCurrency: "CFA",
  displayCurrency: "USD",
  selectedCurrency: "USD",
  exchangeRate: 623,
  hasExchangeRate: true,
  isLoadingRate: false,
  isLoadingCompany: false,
  isMultiCurrency: true,
  setCurrency: unused,
  toggleCurrency: unused,
  formatAmount: unused,
  formatAmountRaw: unused,
  formatCashAmount: unused,
  formatHistoricalBaseAmount: unused,
  formatTransactionAmount: unused,
  formatCurrentCashTranslation: unused,
  formatNewTransactionPreview: unused,
  convertToDisplay: unused,
  convertToUSD: unused,
};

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
    <CurrencyContext.Provider value={{ ...state }}>
      <table>
        <tbody>
          <tr>
            <PropertyRentalGuaranteeCell u={unit} isPropertiesRental={false} />
          </tr>
        </tbody>
      </table>
    </CurrencyContext.Provider>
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
