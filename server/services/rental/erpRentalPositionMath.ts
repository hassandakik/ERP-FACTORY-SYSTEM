import {
  divideInventoryValues,
  inventoryMoney,
  subtractInventoryValues,
  toInventoryDecimal,
  type InventoryNumericInput,
} from "../../lib/inventoryMath";
import { getRentalBillingDay, getRentalPeriodDueDate, rentalBillingTerms } from "./rentalPeriodService";

export interface TenantRentalContract {
  id: number;
  currency: string | null;
  startDate: string | Date;
  billingPolicy?: string | null;
  openingProration?: string | null;
  openingAmount?: InventoryNumericInput | null;
}

export interface RentalOutstanding {
  prepaidRent: number;
  rentPayable: number;
}

type MonthlyAmount = {
  contractId: number;
  year: number;
  month: number;
  expectedAmount: InventoryNumericInput;
};

type PostedPaymentTotal = { contractId: number; paid: InventoryNumericInput };

export function expectedTenantRentByContract(
  contracts: readonly TenantRentalContract[],
  rows: readonly MonthlyAmount[],
  asOf: string
) {
  const billingDayByContract = new Map(
    contracts.map((contract) => [
      contract.id,
      getRentalBillingDay(contract.startDate, contract.id, rentalBillingTerms(contract)),
    ])
  );
  const expected = new Map<number, ReturnType<typeof toInventoryDecimal>>();
  for (const row of rows) {
    const billingDay = billingDayByContract.get(row.contractId);
    const contract = contracts.find((item) => item.id === row.contractId);
    if (
      !billingDay ||
      !contract ||
      getRentalPeriodDueDate(
        row.year,
        row.month,
        billingDay,
        row.contractId,
        rentalBillingTerms(contract),
        contract.startDate
      ) > asOf
    )
      continue;
    expected.set(
      row.contractId,
      (expected.get(row.contractId) ?? toInventoryDecimal(0)).plus(toInventoryDecimal(row.expectedAmount))
    );
  }
  return expected;
}

/** ERP's existing report policy: do not net one contract's credit against another's debt. */
export function calculateErpRentalPositions(
  contracts: readonly TenantRentalContract[],
  expected: ReadonlyMap<number, InventoryNumericInput>,
  payments: readonly PostedPaymentTotal[],
  currentCfaRate: number,
  kitweZmwRate?: string,
  nativeRatesByContract?: ReadonlyMap<number, InventoryNumericInput>
): RentalOutstanding {
  const paidMap = new Map(payments.map((row) => [row.contractId, toInventoryDecimal(row.paid)]));
  let prepaidRent = toInventoryDecimal(0);
  let rentPayable = toInventoryDecimal(0);
  const cfaRate = toInventoryDecimal(currentCfaRate);
  for (const contract of contracts) {
    const net = subtractInventoryValues(paidMap.get(contract.id), expected.get(contract.id) ?? 0);
    if (net.isZero()) continue;
    const rate =
      contract.currency === "CFA" && cfaRate.isPositive()
        ? cfaRate
        : nativeRatesByContract?.get(contract.id)
          ? toInventoryDecimal(nativeRatesByContract.get(contract.id)!)
          : contract.id === 52 && contract.currency === "ZMW" && kitweZmwRate
            ? toInventoryDecimal(kitweZmwRate)
            : null;
    const usd = rate?.isPositive() ? divideInventoryValues(net, rate) : net;
    if (usd.isPositive()) prepaidRent = prepaidRent.plus(usd);
    else if (usd.isNegative()) rentPayable = rentPayable.plus(usd.abs());
  }
  return {
    prepaidRent: Number(inventoryMoney(prepaidRent)),
    rentPayable: Number(inventoryMoney(rentPayable)),
  };
}
