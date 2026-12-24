/** Live Factory Profit: cost, reconciliation, material and breakdown tables. */
import { sql } from "drizzle-orm";
import { EXPENSE_KIND_LABELS } from "@shared/factoryIntelligence/config";
import { daysBetween, monthOf } from "@shared/factoryIntelligence/calendar";
import type { ReportRow, ReportTable } from "@shared/factoryIntelligence/report";
import { db } from "../../db";
import { resultRows } from "../../lib/queryResult";
import { sqlArray } from "../../lib/sqlArray";
import { type Amount, dec, minus, ratio, sumKnown, ZERO } from "./decimal";
import { EMPTY_FACT, type ProductionFact } from "./productionFacts";
import { allocateRow, type OverviewProfit, type ProfitModel } from "./profitModel";
import { cell, col } from "./reportBuilder";
import { type ReportContext } from "./reportContext";

const SOURCE_LABEL = { recorded: "Recorded", estimated: "Estimated", missing: "Not configured" } as const;

export function costTable(model: ProfitModel): ReportTable {
  const { totals } = model;
  const line = (label: string, amount: Amount, source: string): ReportRow => ({
    line: label,
    source,
    amount: cell(amount, "money"),
    per_kg: cell(ratio(amount, totals.kg), "rate"),
    per_bale: cell(ratio(amount, dec(totals.bales)), "money"),
    share: cell(ratio(amount, totals.value)?.times(100) ?? null, "percent"),
  });
  return {
    id: "costs",
    title: "Profit calculation",
    note: "Amounts marked Not configured are unknown, not zero.",
    columns: [
      col("line", "Line"),
      col("source", "Source"),
      col("amount", "Amount", "money"),
      col("per_kg", "Per KG", "rate"),
      col("per_bale", "Per bale", "money"),
      col("share", "% of value", "percent"),
    ],
    rows: [
      line("Finished production value", totals.value, "Estimated"),
      line("Raw material consumed", totals.materialCost, "Recorded"),
      line("Recorded waste", totals.wasteCost, "Recorded"),
      line("Direct labor", totals.labor.direct, SOURCE_LABEL[totals.labor.source]),
      ...totals.parts
        .filter((part) => part.kind !== "indirect")
        .map((part) => line(EXPENSE_KIND_LABELS[part.kind], part.amount, SOURCE_LABEL[part.source])),
      line("Gross production profit", totals.grossProfit, "Estimated"),
      line("Indirect labor", totals.labor.indirect, SOURCE_LABEL[totals.labor.source]),
      ...totals.parts
        .filter((part) => part.kind === "indirect")
        .map((part) => line(EXPENSE_KIND_LABELS[part.kind], part.amount, SOURCE_LABEL[part.source])),
      line("Operating profit", totals.operatingProfit, "Estimated"),
    ],
  };
}

export function overviewTable(model: ProfitModel, overview: OverviewProfit): ReportTable {
  const { totals } = model;
  const step = (label: string, amount: Amount): ReportRow => ({ step: label, amount: cell(amount, "money") });
  const other = totals.parts.reduce((sum, part) => sum.plus(part.amount ?? 0), ZERO);
  return {
    id: "overview",
    title: "Compared with Production Profit on the Factory Overview",
    note: "The Overview figure is unchanged. It covers material only; this estimate goes on to labor and expenses.",
    columns: [col("step", "Step"), col("amount", "Amount", "money")],
    rows: [
      step("Production Profit on the Overview", overview.profit),
      step("Different selling price basis", totals.value?.minus(overview.value) ?? null),
      step(
        "Different material cost basis",
        totals.materialCost ? overview.weightCost.minus(totals.materialCost) : null
      ),
      step("Recorded waste", totals.wasteCost?.negated() ?? null),
      step("Labor", sumKnown([totals.labor.direct, totals.labor.indirect])?.negated() ?? null),
      step("Energy, packaging, other direct and indirect costs", other.negated()),
      step("Estimated operating profit", totals.operatingProfit),
    ],
  };
}

export function materialTable(model: ProfitModel): ReportTable {
  const { material, totals } = model;
  const row = (label: string, kg: Amount, value: Amount): ReportRow => ({
    line: label,
    kg: cell(kg, "kg"),
    value: cell(value, "money"),
  });
  return {
    id: "material",
    title: "Material flow",
    note: "Profit uses only the material inside finished bales and recorded waste. What is still on the table is not a cost of this period.",
    columns: [col("line", "Line"), col("kg", "KG", "kg"), col("value", "Cost", "money")],
    rows: [
      row("Opening Balance on Table", material.openingTableKg, material.openingTableValue),
      row("Raw material introduced", material.introducedKg, material.introducedCost),
      row("Finished bales", totals.kg, totals.materialCost),
      row("Recorded waste", material.wasteKg, totals.wasteCost),
      row("Closing Balance on Table", material.closingTableKg, material.closingTableValue),
    ],
  };
}

export function breakdownTable(
  context: ReportContext,
  model: ProfitModel,
  spec: { id: string; title: string; first: string; facts: ProductionFact[]; detail?: string; note?: string }
): ReportTable {
  const materialOnly = spec.id === "category" || spec.id === "item" || spec.id === "destination";
  return {
    id: spec.id,
    title: spec.title,
    note: materialOnly
      ? "Profit equals Value minus Material. Labor, waste and expenses are excluded."
      : spec.note ?? "Labor, waste and expenses are shared by KG (estimated).",
    columns: [
      col("label", spec.first),
      ...(spec.id === "item" ? [col("key", "Article code"), col("category", "Category")] : []),
      col("bales", "Bales", "bales"),
      col("kg", "KG", "kg"),
      col("value", "Value", "money"),
      col("material", "Material", "money"),
      ...(materialOnly ? [] : [col("cost", "Total cost", "money")]),
      col("profit", "Profit", "money"),
      ...(materialOnly ? [] : [col("margin", "Margin %", "percent")]),
      col("profit_kg", "Profit / KG", "rate"),
      col("unpriced", "Bales without price", "bales", { optional: true }),
    ],
    rows: spec.facts.map((fact) => {
      const labor =
        spec.id === "day" ? (model.laborFacts?.day.find((day) => day.key === fact.key)?.total ?? null) : null;
      const row = allocateRow(model, context, fact, labor);
      const costColumns: ReportRow = {};
      if (!materialOnly) {
        costColumns.cost = cell(row.cost, "money");
        costColumns.margin = cell(row.margin, "percent");
      }
      const profit = materialOnly ? minus(row.value, row.raw) : row.profit;
      return {
        key: fact.key,
        label: fact.label,
        category: fact.category,
        bales: cell(fact.bales, "bales"),
        kg: cell(fact.kg, "kg"),
        value: cell(row.value, "money"),
        material: cell(row.raw, "money"),
        ...costColumns,
        profit: cell(profit, "money"),
        profit_kg: cell(materialOnly ? ratio(profit, fact.kg) : row.profitPerKg, "rate"),
        unpriced: fact.unpricedBales,
      };
    }),
    ...(spec.detail ? { detail: { [spec.detail]: "key" } } : {}),
  };
}

type SupplierShare = { batch: string; supplier: string; share: string };

/** Each batch's output divided by the KG its suppliers put in; carried-over material keeps its own line. */
export async function supplierFacts(companyId: number, batches: ProductionFact[]): Promise<ProductionFact[]> {
  const ids = batches.map((batch) => Number(batch.key)).filter(Number.isSafeInteger);
  if (ids.length === 0) return [];
  const rows = resultRows<SupplierShare>(
    await db.execute(sql`
      SELECT ms.mix_batch_id::text AS batch,
             CASE WHEN ms.source_batch_id IS NOT NULL THEN 'Carried from another batch'
                  ELSE COALESCE(s.name, 'Supplier not recorded') END AS supplier,
             SUM(ms.weight_kg) / NULLIF(SUM(SUM(ms.weight_kg)) OVER (PARTITION BY ms.mix_batch_id), 0) AS share
        FROM factory_mix_batch_sources ms
        JOIN factory_mix_batches mb ON mb.id = ms.mix_batch_id AND mb.company_id = ${companyId}
        LEFT JOIN factory_containers c ON c.id = ms.container_id AND c.company_id = ${companyId}
        LEFT JOIN factory_suppliers s ON s.id = COALESCE(ms.inventory_supplier_id, ms.supplier_id, c.supplier_id) AND s.company_id = ${companyId}
       WHERE ms.mix_batch_id = ANY(${sqlArray(ids)}) GROUP BY ms.mix_batch_id, 2`)
  );
  const shares = new Map<string, SupplierShare[]>();
  for (const row of rows) shares.set(row.batch, [...(shares.get(row.batch) ?? []), row]);
  const totals = new Map<string, ProductionFact>();
  for (const batch of batches)
    for (const { supplier, share } of shares.get(batch.key) ?? [
      { batch: batch.key, supplier: "Supplier not recorded", share: "1" },
    ]) {
      const sum = totals.get(supplier) ?? { ...EMPTY_FACT, key: supplier, label: supplier };
      totals.set(supplier, {
        ...sum,
        bales: sum.bales + dec(batch.bales).times(share).toNumber(),
        kg: sum.kg.plus(batch.kg.times(share)),
        value: sumKnown([sum.value, batch.value?.times(share) ?? null]),
        baleCost: sumKnown([sum.baleCost, batch.baleCost?.times(share) ?? null]),
      });
    }
  return [...totals.values()].sort((a, b) => b.kg.comparedTo(a.kg));
}

/** Days for up to a quarter, then months, so a chart stays readable and the payload small. */
export function trendRows(
  context: Pick<ReportContext, "from" | "to">,
  rows: ReportRow[],
  fields: readonly string[]
): ReportRow[] {
  if (daysBetween(context.from, context.to) <= 92) return rows;
  const months = new Map<string, ReportRow>();
  for (const row of rows) {
    const key = monthOf(String(row.key));
    const month = months.get(key) ?? { key, label: key };
    for (const field of fields)
      if (typeof row[field] === "number")
        month[field] = dec(month[field] as number | null)
          .plus(row[field])
          .toNumber();
    months.set(key, month);
  }
  return [...months.values()];
}
