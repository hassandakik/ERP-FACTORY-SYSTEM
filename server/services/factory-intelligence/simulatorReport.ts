/** Baseline for the Price Simulator. The what-if itself runs in the browser and is never sent to a price list. */
import { sql } from "drizzle-orm";
import type { SimulatorReport } from "@shared/factoryIntelligence/report";
import { db } from "../../db";
import { resultRows } from "../../lib/queryResult";
import { baleCte } from "./baleSql";
import { spreadContext } from "./breakEvenModel";
import { dec, known, out, ZERO } from "./decimal";
import { loadProfitModel, noteExpenses } from "./profitModel";
import { report } from "./reportBuilder";
import { type ReportContext, warn } from "./reportContext";

const MAX_ROWS = 5000;
type Row = {
  item: string;
  label: string;
  category: string;
  grade: string;
  destination: string;
  bales: string;
  kg: string;
  price: string | null;
};

export async function simulatorReport(request: ReportContext): Promise<SimulatorReport> {
  const context = spreadContext(request);
  const model = await loadProfitModel(context);
  noteExpenses(context, model);
  const [rowsResult, destinationsResult] = await Promise.all([
    db.execute(sql`
      WITH ${baleCte(context)}
      SELECT item, MAX(item_name) AS label, category, grade, destination, (price IS NULL) AS unpriced,
             COUNT(*) AS bales, SUM(kg) AS kg, AVG(price) AS price
        FROM bale GROUP BY item, category, grade, destination, (price IS NULL)
       ORDER BY SUM(kg) DESC LIMIT ${MAX_ROWS + 1}`),
    db.execute(sql`
      SELECT DISTINCT BTRIM(destination) AS name FROM customer_destination_price_lists
       WHERE company_id = ${context.companyId} AND BTRIM(destination) <> '' ORDER BY 1 LIMIT 500`),
  ]);
  const rows = resultRows<Row>(rowsResult);
  if (rows.length > MAX_ROWS)
    warn(
      context,
      "simulator_truncated",
      `Only the ${MAX_ROWS} largest item lines are simulated. Choose a shorter period.`
    );
  const { totals } = model;
  const labor = (totals.labor.direct ?? ZERO).plus(totals.labor.indirect ?? ZERO);
  const expenses = totals.parts.reduce((sum, part) => sum.plus(part.amount ?? 0), ZERO);
  const material = totals.materialCost?.plus(totals.wasteCost ?? 0) ?? null;
  return {
    ...report(context, "price-simulator", { kpis: [], charts: [], tables: [] }),
    baseline: {
      rows: rows.slice(0, MAX_ROWS).map((row) => ({
        item: row.item,
        label: row.label,
        category: row.category,
        grade: row.grade,
        destination: row.destination,
        bales: Number(row.bales),
        kg: dec(row.kg).toNumber(),
        price: out(known(row.price), 6),
      })),
      materialCost: out(material, 6),
      laborCost: labor.toNumber(),
      expenseCost: expenses.toNumber(),
      fixedCost: totals.fixedCost.toNumber(),
      variableOther: labor.plus(expenses).minus(totals.fixedCost).toNumber(),
    },
    destinations: resultRows<{ name: string }>(destinationsResult).map((row) => row.name),
  };
}
