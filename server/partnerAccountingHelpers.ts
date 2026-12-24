// Extracted from ./partnerAccounting.ts
import { moneyString } from "./lib/money";
import Decimal from "decimal.js";

export type MoneyInput = string | number;

export interface ContainerReservePlan {
  reserveUsd: string;
  expectedDutyUsd: string;
  expectedTransportUsd: string;
  expectedTotalUsd: string;
  reserveHeadroomUsd: string;
}

export interface FundingAllocationPlan {
  fundingBalanceUsd: string;
  inventoryInTransitUsd: string;
  containerReserveUsd: string;
  savingsAvailableUsd: string;
}

export interface SaleEconomics {
  quantity: string;
  revenueUsd: string;
  cogsUsd: string;
  grossProfitUsd: string;
}

export class Phase1AccountingValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "Phase1AccountingValidationError";
  }
}

function decimal(value: MoneyInput, fieldName: string): Decimal {
  const result = new Decimal(value);
  if (!result.isFinite()) {
    throw new Phase1AccountingValidationError(`${fieldName} must be a finite number`);
  }
  return result;
}

export function positive(value: MoneyInput, fieldName: string): Decimal {
  const result = decimal(value, fieldName);
  if (result.lte(0)) {
    throw new Phase1AccountingValidationError(`${fieldName} must be greater than zero`);
  }
  return result;
}

export function nonNegative(value: MoneyInput, fieldName: string): Decimal {
  const result = decimal(value, fieldName);
  if (result.lt(0)) {
    throw new Phase1AccountingValidationError(`${fieldName} cannot be negative`);
  }
  return result;
}

export function buildContainerReservePlan(input: {
  reserveUsd: MoneyInput;
  expectedDutyUsd: MoneyInput;
  expectedTransportUsd: MoneyInput;
}): ContainerReservePlan {
  const reserve = nonNegative(input.reserveUsd, "reserveUsd");
  const duty = nonNegative(input.expectedDutyUsd, "expectedDutyUsd");
  const transport = nonNegative(input.expectedTransportUsd, "expectedTransportUsd");
  const expectedTotal = duty.plus(transport);

  if (expectedTotal.gt(reserve)) {
    throw new Phase1AccountingValidationError(
      `Container reserve is short by ${moneyString(expectedTotal.minus(reserve))}; increase the reserve before allocating the remainder to savings`
    );
  }

  return {
    reserveUsd: moneyString(reserve),
    expectedDutyUsd: moneyString(duty),
    expectedTransportUsd: moneyString(transport),
    expectedTotalUsd: moneyString(expectedTotal),
    reserveHeadroomUsd: moneyString(reserve.minus(expectedTotal)),
  };
}

export function buildFundingAllocationPlan(input: {
  fundingBalanceUsd: MoneyInput;
  inventoryInTransitUsd: MoneyInput;
  containerReserveUsd: MoneyInput;
}): FundingAllocationPlan {
  const funding = nonNegative(input.fundingBalanceUsd, "fundingBalanceUsd");
  const stockOtw = nonNegative(input.inventoryInTransitUsd, "inventoryInTransitUsd");
  const reserve = nonNegative(input.containerReserveUsd, "containerReserveUsd");
  const savings = funding.minus(stockOtw).minus(reserve);

  if (savings.lt(0)) {
    throw new Phase1AccountingValidationError(
      `Funding allocation exceeds the available balance by ${moneyString(savings.abs())}`
    );
  }

  return {
    fundingBalanceUsd: moneyString(funding),
    inventoryInTransitUsd: moneyString(stockOtw),
    containerReserveUsd: moneyString(reserve),
    savingsAvailableUsd: moneyString(savings),
  };
}

export function calculateSaleEconomics(input: {
  quantity: MoneyInput;
  salePricePerUnitUsd: MoneyInput;
  inventoryCostPerUnitUsd: MoneyInput;
}): SaleEconomics {
  const quantity = positive(input.quantity, "quantity");
  const price = nonNegative(input.salePricePerUnitUsd, "salePricePerUnitUsd");
  const cost = nonNegative(input.inventoryCostPerUnitUsd, "inventoryCostPerUnitUsd");
  const revenue = quantity.times(price);
  const cogs = quantity.times(cost);

  return {
    quantity: quantity.toString(),
    revenueUsd: moneyString(revenue),
    cogsUsd: moneyString(cogs),
    grossProfitUsd: moneyString(revenue.minus(cogs)),
  };
}
