import { render } from "@testing-library/react";
import { expect, it } from "vitest";
import { CurrencyContextValueProvider, type Currency } from "@/contexts/CurrencyContextValueProvider";
import { PropertyRentalGuaranteeCell } from "./PropertyRentalGuaranteeCell";
import type { Unit } from "./property-rental/types";

const unused = () => "";

function rowIn(selectedCurrency: Currency, unit: Unit) {
  return (
    <CurrencyContextValueProvider
      selectedCurrency={selectedCurrency}
      setCurrency={() => undefined}
      toggleCurrency={() => undefined}
      exchangeRate={623}
      isLoadingRate={false}
      isLoadingCompany={false}
      baseCurrency="CFA"
      displayCurrency="USD"
      isMultiCurrency={true}
      hasExchangeRate={true}
      formatAmount={unused}
      formatAmountRaw={unused}
      formatCashAmount={unused}
      formatTransactionAmount={unused}
      formatHistoricalBaseAmount={unused}
      formatCurrentCashTranslation={unused}
      formatNewTransactionPreview={unused}
      convertToDisplay={(value) => value}
      convertToUSD={(value) => value}
    >
      <table>
        <tbody>
          <tr>
            <PropertyRentalGuaranteeCell u={unit} isPropertiesRental={false} />
          </tr>
        </tbody>
      </table>
    </CurrencyContextValueProvider>
  );
}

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
  const { container, rerender } = render(rowIn("USD", unit));
  expect(container.textContent).toBe("Paid · $995.18");
  rerender(rowIn("CFA", unit));
  expect(container.textContent).toBe("Paid · CFA 620,000");
  rerender(rowIn("USD", unit));
  expect(container.textContent).toBe("Paid · $995.18");
  expect(unit.guaranteeRemaining).toBe(620000);
});
