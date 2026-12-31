import type Decimal from "decimal.js";
import { netPositionBusinessDay } from "@shared/factoryNetPositionAsOf";
import { MoneyDecimal, toMoney } from "../../../lib/money";
import { baleCost, type BaleSale, type BaleSnapshot } from "./factoryBaleStock";
import type { FactoryState, FactoryStep } from "./factoryHistory";
import { returnAmounts, saleAmounts } from "./profitabilityMath";
import type { CompanyReportData, ReportLine, ReportPlace, ReportSales } from "./reportRow";

export interface PosBaleSale {
  saleId: number;
  saleNumber: string;
  day: string;
  /** Null when it was sold in another currency: its dollar amount is not on the bale. */
  price: Decimal | null;
}

export interface FactoryBalePeriod {
  factoryName: string;
  startDate: string;
  endDate: string;
  timeZone: string;
  opening: BaleSnapshot;
  closing: BaleSnapshot;
  orders: ReadonlyMap<number, FactoryState>;
  steps: readonly FactoryStep[];
  posSales: ReadonlyMap<number, PosBaleSale>;
}

export function factoryPlace(factoryName: string, item: Omit<ReportPlace, "locationId" | "locationName">): ReportPlace {
  return { locationId: null, locationName: factoryName, ...item };
}

export function balePlace(factoryName: string, bale: FactoryState): ReportPlace {
  const code = bale.article_code ?? "";
  return factoryPlace(factoryName, {
    itemId: Number(bale.product_id ?? 0),
    itemKind: bale.product_id === null ? `bale-${code}` : "bale",
    code,
    name: bale.product_name ?? "",
    groupName: bale.category ?? "",
    uom: "BL",
  });
}

function leftBecause(bale: FactoryState | undefined): string {
  if (!bale || bale.deleted_at !== null) return bale?.waste_dispatch_id ? "waste" : "removed";
  if (bale.status === "DISPATCHED") return "dispatch";
  if (bale.status === "REPACKED") return "repacked";
  return bale.status === "SOLD" ? "sold-without-invoice" : "removed";
}

type Move = Pick<ReportLine, "direction" | "category" | "day"> &
  Partial<Pick<ReportLine, "document" | "sales">> & { cost: Decimal; quantity?: Decimal };

const one = new MoneyDecimal(1);

/** The sale, the cancelled sale, or neither, that the period brought a bale. */
function baleSales(period: FactoryBalePeriod, id: number, left: boolean) {
  const before = period.opening.sale(id);
  const after = period.closing.sale(id);
  const sameOrder = before?.orderId === after?.orderId;
  const pos = left && !after ? (period.posSales.get(id) ?? null) : null;
  return { sold: sameOrder ? null : after, cancelled: sameOrder ? null : before, pos };
}

function orderDocument(period: FactoryBalePeriod, sale: BaleSale): ReportLine["document"] {
  const label = period.orders.get(sale.orderId)?.invoice_number ?? String(sale.orderId);
  return { kind: "factory-order", id: sale.orderId, label };
}

/** Hundreds of bales share an invoice, so its day is worked out once. */
function daysIn(timeZone: string): (instant: string) => string {
  const known = new Map<string, string>();
  return (instant) => {
    const day = known.get(instant) ?? netPositionBusinessDay(new Date(`${instant}Z`), timeZone);
    known.set(instant, day);
    return day;
  };
}

type BaleWork = FactoryBalePeriod & { dayOf: (instant: string) => string };

/** The invoice's own day, or the nearest day of the period when it was recorded late. */
function saleDay(period: BaleWork, sale: BaleSale): string {
  const finalizedAt = period.orders.get(sale.orderId)?.finalized_at;
  const day = finalizedAt ? period.dayOf(String(finalizedAt)) : period.endDate;
  if (day < period.startDate) return period.startDate;
  return day > period.endDate ? period.endDate : day;
}

type BaleSaleChange = ReturnType<typeof baleSales>;
interface BaleChange extends BaleSaleChange {
  held: { before: boolean; after: boolean };
  opened: FactoryState | undefined;
  closed: FactoryState | undefined;
  cost: Decimal;
  lastDay: string;
}

function baleArrival(period: BaleWork, bale: BaleChange, firstDay: string): Move {
  const { cancelled, opened, cost } = bale;
  const category = cancelled ? "sale-cancelled" : opened ? "back-in-stock" : "production";
  return {
    direction: "inwards",
    category,
    day: opened ? bale.lastDay : firstDay,
    cost,
    sales: cancelled && returnAmounts({ quantity: one, amount: cancelled.price, cost: baleCost(opened) }),
    document: cancelled && orderDocument(period, cancelled),
  };
}

function baleDeparture(period: BaleWork, { sold, pos, cost, closed, lastDay }: BaleChange): Move {
  const sale = (price: Decimal | null): ReportSales => saleAmounts({ quantity: one, amount: price, cost });
  const left = { direction: "outwards", cost } as const;
  if (sold) {
    const document = orderDocument(period, sold);
    return { ...left, category: "sale", day: saleDay(period, sold), document, sales: sale(sold.price) };
  }
  if (pos) return { ...left, category: "sale", day: pos.day, sales: sale(pos.price) };
  return { ...left, category: leftBecause(closed), day: lastDay };
}

function costChange({ held, opened, cost, lastDay }: BaleChange): Move[] {
  const change = held.before ? cost.minus(baleCost(opened)) : new MoneyDecimal(0);
  if (change.isZero()) return [];
  const quantity = new MoneyDecimal(0);
  return [{ direction: "adjustments", category: "cost-change", day: lastDay, cost: change, quantity }];
}

function baleMoves(period: BaleWork, id: number, days: readonly string[]): Move[] {
  const held = { before: period.opening.isStock(id), after: period.closing.isStock(id) };
  const opened = period.opening.bales.get(id);
  const closed = period.closing.bales.get(id);
  const cost = baleCost(closed ?? opened);
  const sales = baleSales(period, id, held.before && !held.after);
  const bale: BaleChange = { ...sales, held, opened, closed, cost, lastDay: days.at(-1) ?? period.endDate };
  const moves: Move[] = [];

  const leaves = sales.sold !== null || (!held.after && (held.before || sales.cancelled !== null));
  const arrivals = Number(held.after) - Number(held.before) + Number(leaves);
  if (arrivals > 0) moves.push(baleArrival(period, bale, days[0] ?? period.startDate));
  if (leaves) moves.push(baleDeparture(period, bale));
  return [...moves, ...costChange(bale)];
}

/**
 * Every bale is either stock at the start, made or put back in the period, sold
 * or otherwise gone, or stock at the end. Written this way the bales always add
 * up, however often one was scanned on and off an order in between.
 */
export function factoryBaleLines(period: FactoryBalePeriod): Pick<CompanyReportData, "opening" | "lines"> {
  const work: BaleWork = { ...period, dayOf: daysIn(period.timeZone) };
  const days = new Map<number, string[]>();
  for (const step of period.steps) days.set(step.recordId, [...(days.get(step.recordId) ?? []), step.day]);
  const opening: CompanyReportData["opening"] = [];
  const lines: ReportLine[] = [];
  for (const id of new Set([...period.opening.bales.keys(), ...period.closing.bales.keys()])) {
    const bale = period.closing.bales.get(id) ?? period.opening.bales.get(id);
    if (!bale) continue;
    const place = balePlace(period.factoryName, bale);
    if (period.opening.isStock(id)) {
      opening.push({ place, amount: { quantity: one, value: baleCost(period.opening.bales.get(id)) } });
    }
    for (const move of baleMoves(work, id, days.get(id) ?? [])) {
      const { cost, quantity = one, document = null, sales = null, ...rest } = move;
      lines.push({
        ...rest,
        place,
        sourceKey: `bale:${id}`,
        voucherId: null,
        document,
        sales,
        quantity,
        value: toMoney(cost),
      });
    }
  }
  return { opening, lines };
}
