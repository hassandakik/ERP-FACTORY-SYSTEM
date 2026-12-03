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
      getRentalPeriodDueDate(row.year, row.month, billingDay, row.contractId, rentalBillingTerms(contract)) > asOf
    )
      continue;
    expected.set(
      row.contractId,
      (expected.get(row.contractId) ?? toInventoryDecimal(0)).plus(toInventoryDecimal(row.expectedAmount))
    );
  }
  return expected;
}

/** Native-currency rates (foreign units per USD) used to report non-USD rent balances in USD. */
export interface ErpRentalFxRates {
  /** Legacy Kitwe House (contract 52) ZMW rate. */
  kitweZmwRate?: string;
  /** Per-contract native rates for calendar-month foreign-currency leases. */
  nativeRatesByContract?: ReadonlyMap<number, InventoryNumericInput>;
}

/** The rate that converts a contract's native balance to USD, or null when it is already USD. */
function contractUsdRate(
  contract: TenantRentalContract,
  cfaRate: ReturnType<typeof toInventoryDecimal>,
  fx: ErpRentalFxRates | undefined
): ReturnType<typeof toInventoryDecimal> | null {
  const nativeRate = fx?.nativeRatesByContract?.get(contract.id);
  if (contract.currency === "CFA" && cfaRate.isPositive()) return cfaRate;
  if (nativeRate) return toInventoryDecimal(nativeRate);
  if (contract.id === 52 && contract.currency === "ZMW" && fx?.kitweZmwRate) {
    return toInventoryDecimal(fx.kitweZmwRate);
  }
  return null;
}

/** ERP's existing report policy: do not net one contract's credit against another's debt. */
export function calculateErpRentalPositions(
  contracts: readonly TenantRentalContract[],
  expected: ReadonlyMap<number, InventoryNumericInput>,
  payments: readonly PostedPaymentTotal[],
  currentCfaRate: number,
  fx?: ErpRentalFxRates
): RentalOutstanding {
  const paidMap = new Map(payments.map((row) => [row.contractId, toInventoryDecimal(row.paid)]));
  let prepaidRent = toInventoryDecimal(0);
  let rentPayable = toInventoryDecimal(0);
  const cfaRate = toInventoryDecimal(currentCfaRate);
  for (const contract of contracts) {
    const net = subtractInventoryValues(paidMap.get(contract.id), expected.get(contract.id) ?? 0);
    if (net.isZero()) continue;
    const rate = contractUsdRate(contract, cfaRate, fx);
    const usd = rate?.isPositive() ? divideInventoryValues(net, rate) : net;
    if (usd.isPositive()) prepaidRent = prepaidRent.plus(usd);
    else if (usd.isNegative()) rentPayable = rentPayable.plus(usd.abs());
  }
  return {
    prepaidRent: Number(inventoryMoney(prepaidRent)),
    rentPayable: Number(inventoryMoney(rentPayable)),
  };
}
