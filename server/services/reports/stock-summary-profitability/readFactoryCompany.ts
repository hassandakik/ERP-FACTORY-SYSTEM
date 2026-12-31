import { eq } from "drizzle-orm";
import { companySettings, factoryContainers } from "@shared/schema";
import { companyTimeZone } from "@shared/companyTimeZone";
import {
  STOCK_REPORT_RAW_GROUP,
  STOCK_REPORT_WIP_GROUP,
  type StockReportCheck,
} from "@shared/stockSummaryProfitability";
import type { DbTransaction } from "../../../db";
import { sumMoney } from "../../../lib/money";
import { factoryStockValuation } from "../../accounting/perpetualInventory/factoryValuation";
import { factoryBaleLines, factoryPlace } from "./factoryBaleLines";
import { baleSnapshot, isInvoiced, snapshotCost, type BaleSnapshot } from "./factoryBaleStock";
import type { FactoryState, FactoryTable } from "./factoryHistory";
import { factoryLotLines, lotLacksCost, lotStock, mixLot, rawLot, type LotKind } from "./factoryLotLines";
import { factoryHistoryStart, readFactoryBales, readFactoryTable, type FactoryScope } from "./readFactoryHistory";
import { readFactoryLedger, readPosBaleSales } from "./readFactoryEvidence";
import type { CompanyPeriod } from "./readErpCompany";
import { compareRounded, coverageCheck, notApplicable } from "./reportChecks";
import { oneGroupPerItem } from "./reportTotals";
import type { CompanyReportData } from "./reportRow";

async function lotKinds(tx: DbTransaction, companyId: number, factoryName: string): Promise<[LotKind, LotKind]> {
  const containers = await tx
    .select({ id: factoryContainers.id, number: factoryContainers.containerNumber })
    .from(factoryContainers)
    .where(eq(factoryContainers.companyId, companyId));
  const numbers = new Map(containers.map((container) => [container.id, container.number ?? ""]));
  const raw: LotKind = {
    ...{ key: "raw", received: "raw-received", used: "raw-used", reverse: "raw-put-back", document: "raw-material" },
    lot: rawLot,
    place: (id, state) =>
      factoryPlace(factoryName, {
        ...{ itemId: id, itemKind: "raw", name: "", groupName: STOCK_REPORT_RAW_GROUP, uom: "KG" },
        code: numbers.get(Number(state.container_id)) || `#${id}`,
      }),
  };
  const mix: LotKind = {
    ...{ key: "mix", received: "mix-made", used: "mix-pressed", reverse: "mix-put-back", document: "mix-batch" },
    lot: mixLot,
    place: (id, state) =>
      factoryPlace(factoryName, {
        ...{ itemId: id, itemKind: "mix", name: state.name ?? "", groupName: STOCK_REPORT_WIP_GROUP, uom: "KG" },
        code: state.batch_code ?? `#${id}`,
      }),
  };
  return [raw, mix];
}

const lots = (states: ReadonlyMap<number, FactoryState>, kind: LotKind) => [...states.values()].map(kind.lot);

/**
 * The same rules on today's rows must give the factory's own valuation of
 * today. That holds for any period: the start and the end are the same rows
 * with the recorded changes undone.
 */
async function liveStockCheck(
  tx: DbTransaction,
  companyId: number,
  today: BaleSnapshot,
  tables: readonly (readonly [LotKind, FactoryTable])[]
): Promise<StockReportCheck> {
  const live = await factoryStockValuation(tx, companyId);
  const lotValues = tables.map(([kind, table]) => lots(table.current, kind).map((lot) => lotStock(lot).value));
  const bales = snapshotCost(today);
  const mine = sumMoney([...lotValues.flat(), bales.cost]);
  const theirs = sumMoney([live.raw, live.wip, live.finished]);
  const counted = lotValues.flat().filter((value) => !value.isZero()).length + bales.bales;
  const explained = mine
    .minus(theirs)
    .abs()
    .lte(sumMoney([counted * 0.005, 0.02]));
  return compareRounded("factory-live-stock", mine, theirs, explained ? 0 : 1);
}

function costCoverage(
  closing: BaleSnapshot,
  tables: readonly (readonly [LotKind, FactoryTable])[],
  data: CompanyReportData
) {
  const unpricedLots = tables.flatMap(([kind, table]) => lots(table.closing, kind)).filter(lotLacksCost).length;
  const soldWithoutCost = data.lines.reduce((count, line) => count + (line.sales?.missingCostLines ?? 0), 0);
  return coverageCheck("cost-coverage", unpricedLots + snapshotCost(closing).withoutCost + soldWithoutCost);
}

/**
 * Beirut Factory and German Goods: raw material, mixes waiting to be pressed
 * and finished bales, from the factory's own books. The ERP items that mirror
 * its bales are never read, so nothing is counted twice.
 *
 * Returns the first day that can be reported when the period starts before the
 * factory's changes were recorded: an older opening cannot be known.
 */
export async function readFactoryCompany(
  tx: DbTransaction,
  period: CompanyPeriod,
  factoryName: string
): Promise<CompanyReportData | { availableFrom: string | null }> {
  const { companyId, startDate, endDate } = period;
  const [settings] = await tx
    .select({ timezone: companySettings.timezone })
    .from(companySettings)
    .where(eq(companySettings.companyId, companyId))
    .limit(1);
  const timeZone = companyTimeZone(settings?.timezone);
  const availableFrom = await factoryHistoryStart(tx, timeZone);
  if (availableFrom === null || startDate < availableFrom) return { availableFrom };

  const scope: FactoryScope = { companyId, startDate, endDate, timeZone };
  const orders = await readFactoryTable(tx, "customer_orders", scope);
  const { bales, lines } = await readFactoryBales(tx, scope, orders);
  const opening = baleSnapshot(bales.opening, lines.opening, orders.opening);
  const closing = baleSnapshot(bales.closing, lines.closing, orders.closing);
  const kinds = await lotKinds(tx, companyId, factoryName);
  const tables = [
    [kinds[0], await readFactoryTable(tx, "factory_raw_stock", scope)],
    [kinds[1], await readFactoryTable(tx, "factory_mix_batches", scope)],
  ] as const;
  const parts = [
    factoryBaleLines({
      ...{ factoryName, startDate, endDate, timeZone, opening, closing, orders: orders.closing, steps: bales.steps },
      posSales: await readPosBaleSales(tx, scope),
    }),
    ...tables.map(([kind, table]) => factoryLotLines(kind, table)),
  ];
  const opened = parts.flatMap((part) => part.opening);
  const entries = oneGroupPerItem([...opened, ...parts.flatMap((part) => part.lines)]);
  const data: CompanyReportData = {
    source: "factory",
    opening: entries.filter((entry) => "amount" in entry),
    lines: entries.filter((entry) => "direction" in entry),
    checks: [],
    warnings: [],
  };
  const ledger = await readFactoryLedger(tx, scope, data.lines, (orderId) => {
    const order = orders.closing.get(orderId);
    return order !== undefined && isInvoiced(order);
  });
  for (const line of data.lines) {
    if (line.document?.kind === "factory-order") line.voucherId = ledger.voucherByOrder.get(line.document.id) ?? null;
  }
  const today = baleSnapshot(bales.current, lines.current, orders.current);
  data.checks = [
    await liveStockCheck(tx, companyId, today, tables),
    ledger.check,
    // Factory invoices book their cost only once the company keeps perpetual inventory.
    notApplicable("cost-of-sales"),
    costCoverage(closing, tables, data),
    coverageCheck("history-coverage", 0),
  ];
  return data;
}
