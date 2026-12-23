/** Factory Reconciliation: each expected balance, what it is compared with, and what a difference means. */
import type Decimal from "decimal.js";
import type { ReportRow } from "@shared/factoryIntelligence/report";
import { db } from "../../db";
import { reconcilePerpetualInventory } from "../accounting/perpetualInventory/reconciliation";
import { loadMaterialFacts, type MaterialFacts } from "./costFacts";
import { type Amount, dec, known, minus, ZERO } from "./decimal";
import { loadProductionFacts, totalFact } from "./productionFacts";
import {
  type BaleCostCheck,
  dayBefore,
  type FinishedFlow,
  loadBaleCostCheck,
  loadFinishedFlow,
  loadObservations,
  loadRawFlow,
  type Observation,
  observationOn,
  type RawFlow,
} from "./reconciliationFlows";
import { type ReportContext } from "./reportContext";

export type ReconciliationStatus = "Reconciled" | "Warning" | "Unexplained" | "Insufficient information";

export interface SummaryLine {
  id: string;
  label: string;
  unit: "kg" | "bales" | "money";
  expected: Amount;
  actual: Amount;
  /** Whether `actual` was recorded separately from the movements that give `expected`. */
  independent: boolean;
  /** A difference that is known to come from dates or valuation methods, not from missing goods. */
  explained?: "Timing difference" | "Expected valuation difference";
  basis: string;
}

export function lineStatus(line: SummaryLine, tolerance: number): ReconciliationStatus {
  const difference = minus(line.actual, line.expected);
  if (difference === null) return "Insufficient information";
  const agrees = difference.abs().lte(tolerance);
  // Agreement between two figures from one source proves nothing, so it is never green.
  if (!line.independent) return line.explained && !agrees ? "Warning" : "Insufficient information";
  if (agrees) return "Reconciled";
  return line.explained ? "Warning" : "Unexplained";
}

export function rawExpected(flow: RawFlow): Decimal {
  return flow.openingKg.plus(flow.receivedKg).plus(flow.returnsKg).minus(flow.introducedKg).minus(flow.otherOutKg);
}

/** Negative means more left the table than ever reached it. */
export function tableExpected(
  material: MaterialFacts,
  finishedKg: Decimal,
  openingKg = material.openingTableKg
): Decimal {
  return openingKg.plus(material.introducedKg).minus(finishedKg).minus(material.wasteKg);
}

export function finishedExpected(flow: FinishedFlow) {
  const out = (pick: (part: FinishedFlow["sold"]) => Decimal) =>
    pick(flow.sold).plus(pick(flow.waste)).plus(pick(flow.other));
  return {
    bales: dec(flow.opening.bales + flow.produced.bales).minus(out((part) => dec(part.bales))),
    kg: flow.opening.kg.plus(flow.produced.kg).minus(out((part) => part.kg)),
  };
}

interface Inputs {
  raw: RawFlow;
  material: MaterialFacts;
  finishedKg: Decimal;
  finished: FinishedFlow;
  observations: Observation[];
}

const NO_RECORD = "No separate record exists for this past date. Enter a count to verify it.";
type Checked = Pick<SummaryLine, "actual" | "independent" | "basis">;

/** A count wins over the stored record; `fallback` says what the stored record is. */
function checkedBy(count: { day: string; value: Amount } | null, stored: Amount, fallback: string): Checked {
  if (count?.value) return { actual: count.value, independent: true, basis: `Count of ${count.day}` };
  return stored === null
    ? { actual: null, independent: false, basis: NO_RECORD }
    : { actual: stored, independent: true, basis: fallback };
}

function quantityLines(context: ReportContext, inputs: Inputs): SummaryLine[] {
  const { raw, material, finished, finishedKg, observations } = inputs;
  const countOf = (subject: string, field: "quantityKg" | "bales") => {
    const found = observationOn(observations, subject, context.to);
    return found ? { day: found.observedOn, value: known(found[field]) } : null;
  };
  const table = countOf("table_balance", "quantityKg");
  const openingTable = known(observationOn(observations, "table_balance", dayBefore(context.from))?.quantityKg ?? null);
  const expected = finishedExpected(finished);
  return [
    {
      id: "raw",
      label: "Raw material KG",
      unit: "kg",
      expected: rawExpected(raw),
      ...checkedBy(countOf("raw_material", "quantityKg"), raw.storedKg, "Container received and used counters"),
    },
    {
      id: "production",
      label: "Production KG and Balance on Table",
      unit: "kg",
      expected: tableExpected(material, finishedKg, openingTable ?? material.openingTableKg),
      ...(table?.value
        ? checkedBy(table, null, "")
        : {
            actual: material.closingTableKg,
            independent: false,
            basis:
              "Independent verification unavailable: Balance on Table is itself calculated from the same mixes and bales. Weigh the table and enter the result.",
          }),
    },
    {
      id: "bales",
      label: "Finished bales",
      unit: "bales",
      expected: expected.bales,
      ...checkedBy(
        countOf("finished_stock", "bales"),
        finished.stored ? dec(finished.stored.bales) : null,
        "Stored status of each bale"
      ),
    },
    {
      id: "finished_kg",
      label: "Finished stock KG",
      unit: "kg",
      expected: expected.kg,
      ...checkedBy(countOf("finished_stock", "quantityKg"), finished.stored?.kg ?? null, "Stored status of each bale"),
    },
  ];
}

const ACCOUNT_LABEL: Record<string, string> = {
  INVENTORY: "Ledger: Inventory",
  GOODS_IN_TRANSIT: "Ledger: Goods in transit",
  FACTORY_RAW_MATERIAL_STOCK: "Ledger: Factory raw material",
  FACTORY_WIP: "Ledger: Factory work in progress",
  FACTORY_FINISHED_GOODS: "Ledger: Factory finished goods",
  FACTORY_GOODS_IN_TRANSIT: "Ledger: Factory goods in transit",
  "RETAIL-INVENTORY": "Ledger: Retail inventory",
};

function ledgerLines(ledger: Awaited<ReturnType<typeof reconcilePerpetualInventory>>): SummaryLine[] {
  if (!ledger.cutover)
    return [
      {
        id: "ledger",
        label: "Ledger stock accounts",
        unit: "money",
        expected: null,
        actual: null,
        independent: false,
        basis: "The ledger does not carry stock for this company, so there is nothing to compare.",
      },
    ];
  return ledger.lines.map((line) => ({
    id: `ledger_${line.accountCode}`,
    label: ACCOUNT_LABEL[line.accountCode] ?? `Ledger: ${line.accountCode}`,
    unit: "money",
    expected: dec(line.subLedger),
    actual: dec(line.ledger),
    independent: true,
    ...(line.asOfBasis === "current" ? { explained: "Timing difference" as const } : {}),
    basis: line.basis,
  }));
}

async function moneyLines(
  context: ReportContext,
  inputs: Inputs,
  bales: BaleCostCheck,
  producedCost: Amount
): Promise<{ lines: SummaryLine[]; unposted: ReportRow[] }> {
  if (!context.costs) return { lines: [], unposted: [] };
  const ledger = await reconcilePerpetualInventory(db, context.companyId, context.to);
  const { material, finishedKg, observations } = inputs;
  const tableValue = known(observationOn(observations, "table_balance", context.to)?.value ?? null);
  const lines: SummaryLine[] = [
    {
      id: "table_value",
      label: "Balance on Table value",
      unit: "money",
      expected: material.closingTableValue,
      actual: tableValue,
      independent: tableValue !== null,
      basis:
        tableValue === null
          ? "Independent verification unavailable: no valued count for this date."
          : `Count of ${context.to}`,
    },
    {
      id: "stock_cost",
      label: "Finished stock cost",
      unit: "money",
      expected: bales.atBatchCost,
      actual: bales.recorded,
      independent: false,
      explained: "Expected valuation difference",
      basis: "Internal consistency check: cost stored on each bale against its batch's current cost per KG",
    },
    {
      id: "production_cost",
      label: "Production material cost",
      unit: "money",
      expected: material.ratePerKg?.times(finishedKg) ?? null,
      actual: producedCost,
      independent: false,
      explained: "Expected valuation difference",
      basis:
        "Internal consistency check: cost stored on the bales produced against the cumulative rate that Production Profit uses",
    },
  ];
  lines.push(...ledgerLines(ledger));
  const unposted = ledger.cutover
    ? ledger.unpostedFactoryInvoices.map((invoice) => ({
        detail: Object.values(invoice)
          .filter((value) => value !== null)
          .join(" · "),
      }))
    : [];
  return { lines, unposted };
}

export async function loadSummary(context: ReportContext) {
  const [raw, material] = await Promise.all([loadRawFlow(context), loadMaterialFacts(context)]);
  const [finished, facts] = await Promise.all([loadFinishedFlow(context), loadProductionFacts(context)]);
  context.warnings.clear();
  const total = totalFact(facts);
  const inputs: Inputs = {
    raw,
    material,
    finished,
    finishedKg: total.kg,
    observations: await loadObservations(context.companyId),
  };
  const bales = await loadBaleCostCheck(context);
  const money = await moneyLines(context, inputs, bales, total.bales === 0 ? ZERO : total.baleCost);
  const { kgTolerance, balesTolerance, valueTolerance } = context.config.reconciliation;
  const tolerance = { kg: kgTolerance, bales: balesTolerance, money: valueTolerance };
  const lines = [...quantityLines(context, inputs), ...money.lines].map((line) => ({
    line,
    status: lineStatus(line, tolerance[line.unit]),
  }));
  return { inputs, bales, lines, unposted: money.unposted };
}
