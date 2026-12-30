import { and, asc, eq, inArray, sql, type AnyColumn } from "drizzle-orm";
import {
  containerFreight,
  customerOrderBales,
  factoryBales,
  factoryContainers,
  factoryMixBatchSources,
  factoryRawStock,
  factorySettings,
} from "@shared/schema";
import type { DatabaseOrTransaction } from "../../db";
import { MoneyDecimal, sumMoney, toMoney, type MoneyInput } from "../../lib/money";

export interface ProfitabilityPeriod {
  companyId: number;
  /** Inclusive dates, YYYY-MM-DD. */
  from: string;
  to: string;
}

type Executor = Pick<DatabaseOrTransaction, "select">;

const cents = (value: MoneyInput): number => toMoney(value).toDecimalPlaces(2).toNumber();

const inPeriod = (column: AnyColumn, { from, to }: ProfitabilityPeriod) =>
  and(sql`DATE(${column}) >= ${from}`, sql`DATE(${column}) <= ${to}`);

async function loadCostRates(executor: Executor, companyId: number) {
  const [settings] = await executor.select().from(factorySettings).where(eq(factorySettings.companyId, companyId));
  return { laborPerKg: toMoney(settings?.laborCostPerKg), overheadPerKg: toMoney(settings?.overheadPerKg) };
}

/** The price each bale was ordered at. A bale on several orders keeps the newest line. */
async function loadOrderPrices(executor: Executor, baleIds: number[]): Promise<Map<number, string | null>> {
  if (baleIds.length === 0) return new Map();
  const lines = await executor
    .select({ baleId: customerOrderBales.baleId, priceUsed: customerOrderBales.priceUsed })
    .from(customerOrderBales)
    .where(inArray(customerOrderBales.baleId, baleIds))
    .orderBy(asc(customerOrderBales.id));
  return new Map(lines.map((line) => [line.baleId, line.priceUsed]));
}

/** Cost, sale price and profit of every bale finalized in the period. */
export async function loadBaleProfitability(executor: Executor, period: ProfitabilityPeriod) {
  const { laborPerKg, overheadPerKg } = await loadCostRates(executor, period.companyId);
  const bales = await executor
    .select({
      id: factoryBales.id,
      referenceNumber: factoryBales.referenceNumber,
      productName: factoryBales.productName,
      weightKg: factoryBales.weightKg,
      totalCost: factoryBales.totalCost,
    })
    .from(factoryBales)
    .where(and(eq(factoryBales.companyId, period.companyId), inPeriod(factoryBales.finalizedAt, period)));
  const prices = await loadOrderPrices(
    executor,
    bales.map((bale) => bale.id)
  );

  return bales.map((bale) => {
    const weight = toMoney(bale.weightKg);
    const materialCost = toMoney(bale.totalCost);
    const laborCost = weight.times(laborPerKg);
    const overheadCost = weight.times(overheadPerKg);
    const totalCost = sumMoney([materialCost, laborCost, overheadCost]);
    const price = prices.has(bale.id) ? toMoney(prices.get(bale.id)) : null;
    return {
      baleId: bale.id,
      referenceNumber: bale.referenceNumber,
      productName: bale.productName,
      weightKg: weight.toNumber(),
      materialCost: cents(materialCost),
      laborCost: cents(laborCost),
      overheadCost: cents(overheadCost),
      freightAllocated: 0,
      totalCost: cents(totalCost),
      salePrice: price ? price.toNumber() : null,
      profit: price ? cents(price.minus(totalCost)) : null,
    };
  });
}

/** What the listed containers cost and which bales their mixes made; nothing about other containers is read. */
async function loadContainerEvidence(executor: Executor, companyId: number, containerIds: number[]) {
  const rawStock = await executor
    .select({
      containerId: factoryRawStock.containerId,
      receivedKg: factoryRawStock.receivedKg,
      costPerKg: factoryRawStock.costPerKg,
    })
    .from(factoryRawStock)
    .where(and(eq(factoryRawStock.companyId, companyId), inArray(factoryRawStock.containerId, containerIds)));
  const freight = await executor
    .select({ containerId: containerFreight.containerId, freightAmount: containerFreight.freightAmount })
    .from(containerFreight)
    .where(and(eq(containerFreight.companyId, companyId), inArray(containerFreight.containerId, containerIds)));
  const mixSources = await executor
    .select({ containerId: factoryMixBatchSources.containerId, mixBatchId: factoryMixBatchSources.mixBatchId })
    .from(factoryMixBatchSources)
    .where(inArray(factoryMixBatchSources.containerId, containerIds));
  const mixIds = [...new Set(mixSources.map((source) => source.mixBatchId))];
  const bales = mixIds.length
    ? await executor
        .select({ id: factoryBales.id, mixBatchId: factoryBales.mixBatchId, weightKg: factoryBales.weightKg })
        .from(factoryBales)
        .where(and(eq(factoryBales.companyId, companyId), inArray(factoryBales.mixBatchId, mixIds)))
    : [];
  const prices = await loadOrderPrices(
    executor,
    bales.map((bale) => bale.id)
  );
  return { rawStock, freight, mixSources, bales, prices };
}

/** Cost, revenue and margin of every container created in the period. */
export async function loadContainerProfitability(executor: Executor, period: ProfitabilityPeriod) {
  const containers = await executor
    .select({ id: factoryContainers.id, containerNumber: factoryContainers.containerNumber })
    .from(factoryContainers)
    .where(and(eq(factoryContainers.companyId, period.companyId), inPeriod(factoryContainers.createdAt, period)));
  if (containers.length === 0) return [];

  const rates = await loadCostRates(executor, period.companyId);
  const evidence = await loadContainerEvidence(
    executor,
    period.companyId,
    containers.map((container) => container.id)
  );

  return containers.map((container) => {
    const ofContainer = <T extends { containerId: number | null }>(rows: T[]) =>
      rows.filter((row) => row.containerId === container.id);
    const mixIds = new Set<number | null>(ofContainer(evidence.mixSources).map((source) => source.mixBatchId));
    const bales = evidence.bales.filter((bale) => mixIds.has(bale.mixBatchId));
    const kg = sumMoney(bales.map((bale) => bale.weightKg));
    const totalCost = sumMoney([
      ...ofContainer(evidence.rawStock).map((stock) => toMoney(stock.receivedKg).times(toMoney(stock.costPerKg))),
      ...ofContainer(evidence.freight).map((entry) => entry.freightAmount),
      kg.times(rates.laborPerKg),
      kg.times(rates.overheadPerKg),
    ]);
    const totalRevenue = sumMoney(bales.map((bale) => evidence.prices.get(bale.id)));
    const profit = totalRevenue.minus(totalCost);
    const marginPct = totalRevenue.gt(0) ? profit.div(totalRevenue).times(100) : new MoneyDecimal(0);
    return {
      containerId: container.id,
      containerNumber: container.containerNumber,
      totalCost: cents(totalCost),
      totalRevenue: cents(totalRevenue),
      profit: cents(profit),
      marginPct: cents(marginPct),
    };
  });
}
