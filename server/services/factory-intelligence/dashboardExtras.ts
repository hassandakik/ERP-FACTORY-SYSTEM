/** Owner Control Dashboard: figures and alerts of the other features, for the ones that are switched on. */
import type Decimal from "decimal.js";
import type { OwnerAlert } from "@shared/factoryIntelligence/report";
import { addDays } from "@shared/factoryIntelligence/calendar";
import { loadAging } from "./agingReport";
import { breakEvenKpis } from "./breakEvenKpis";
import { breakEvenContext, loadBreakEven } from "./breakEvenModel";
import { isDead, loadStockItems } from "./deadStockReport";
import { type Amount, dec, known, minus, ratio, spoken } from "./decimal";
import { expensesConfigured } from "./expenseSetup";
import { countChecks } from "./integrityChecks";
import { INTEGRITY_CHECKS } from "./integrityCatalog";
import { loadLaborFacts } from "./laborFacts";
import { loadProductionFacts, totalFact } from "./productionFacts";
import { loadProfitModel } from "./profitModel";
import { kpi, profitTone } from "./reportBuilder";
import { loadSummary } from "./reconciliationSummary";
import { type ReportContext, withPeriod } from "./reportContext";
import { routeOf, type Extra, alert } from "./dashboardFloor";

export async function profitExtra(context: ReportContext): Promise<Extra> {
  const { totals } = await loadProfitModel(context);
  const complete = expensesConfigured(context.config);
  const href = routeOf("live-profit");
  return {
    kpis: [
      kpi(
        "profit",
        complete ? "Estimated production profit" : "Profit before factory expenses",
        totals.operatingProfit,
        {
          kind: "money",
          source: "estimated",
          note: "Operating profit from Live Factory Profit.",
          tone: profitTone(totals.operatingProfit),
          href,
        }
      ),
      kpi("margin", "Estimated margin", totals.marginPercent, {
        kind: "percent",
        source: "estimated",
        note: "Operating profit ÷ production value.",
        tone: profitTone(totals.marginPercent),
        href,
      }),
    ],
    alerts: [],
  };
}

export async function breakEvenExtra(request: ReportContext): Promise<Extra> {
  const context = breakEvenContext(request);
  const point = await loadBreakEven(context);
  const href = routeOf("break-even");
  const { achievementPercent, achievable, breakEvenKg } = point.result;
  const alerts: OwnerAlert[] = [];
  if (achievable === false)
    alerts.push(
      alert(context, {
        id: "break_even_impossible",
        severity: "critical",
        title: "Break-even cannot be reached",
        explanation: "The average value per KG does not exceed the variable cost per KG.",
        href,
      })
    );
  else if (achievementPercent?.lt(100) && expensesConfigured(context.config))
    alerts.push(
      alert(context, {
        id: "break_even",
        severity: "warning",
        title: "Break-even is not reached yet",
        explanation: `${spoken(achievementPercent, 1)}% of ${spoken(breakEvenKg)} KG.`,
        href,
      })
    );
  const achievement = breakEvenKpis(context, point).filter((entry) => entry.id === "achievement");
  return { kpis: achievement.map(({ table: _table, ...entry }) => ({ ...entry, id: "break_even", href })), alerts };
}

export async function laborExtra(context: ReportContext, kg: Decimal): Promise<Extra> {
  const labor = await loadLaborFacts(context);
  const history = withPeriod(context, addDays(context.from, -30), addDays(context.from, -1));
  const [past, pastFacts] = await Promise.all([loadLaborFacts(history), loadProductionFacts(history)]);
  const perKg = ratio(labor.total[0]?.total ?? null, kg);
  const usual = ratio(past.total[0]?.total ?? null, totalFact(pastFacts).kg);
  const limit: Amount = known(context.config.alerts.laborPerKg) ?? usual?.times(1.5) ?? null;
  const href = routeOf("labor-cost");
  const high = perKg !== null && limit !== null && perKg.gt(limit);
  return {
    kpis: [
      kpi("labor", "Labor cost per KG", perKg, {
        kind: "rate",
        source: "estimated",
        note: "From Labor Cost per KG.",
        tone: high ? "warn" : undefined,
        href,
      }),
    ],
    alerts: high
      ? [
          alert(context, {
            id: "labor",
            severity: "warning",
            title: "Labor cost per KG is unusual",
            explanation: `${spoken(perKg, 4)} USD per KG; ${context.config.alerts.laborPerKg === null ? "one and a half times the last 30 days is" : "the limit is"} ${spoken(limit, 4)}.`,
            href,
          }),
        ]
      : [],
  };
}

export async function agingExtra(context: ReportContext): Promise<Extra> {
  const { total } = await loadAging(context);
  return {
    kpis: [
      kpi("aging", "Stock older than 90 days", dec(total.over90), {
        kind: "bales",
        source: "recorded",
        note: "From Stock Aging.",
        tone: Number(total.over90) > 0 ? "warn" : "good",
        href: routeOf("stock-aging"),
      }),
    ],
    alerts: [],
  };
}

const differenceTitle = (line: string) => `Unexplained difference: ${line}`;

export async function deadExtra(context: ReportContext): Promise<Extra> {
  const dead = (await loadStockItems(context)).filter(isDead);
  const bales = dead.reduce((sum, item) => sum + Number(item.row.bales), 0);
  const href = routeOf("dead-stock");
  return {
    kpis: [
      kpi("dead", "Potential dead stock", dec(bales), {
        kind: "bales",
        source: "estimated",
        note: `${dead.length} items, from Dead Stock Detection.`,
        tone: bales > 0 ? "warn" : "good",
        href,
      }),
    ],
    alerts:
      dead.length > 0
        ? [
            alert(context, {
              id: "dead_stock",
              severity: "warning",
              title: "Potential dead stock",
              explanation: `${spoken(bales)} bales of ${dead.length} items have had no outside sale for a long time.`,
              href,
            }),
          ]
        : [],
  };
}

export async function reconciliationExtra(context: ReportContext): Promise<Extra> {
  const { lines } = await loadSummary(context);
  const counts = await countChecks(context);
  const href = routeOf("balance-control");
  const unexplained = lines.filter((entry) => entry.status === "Unexplained");
  const alerts = unexplained.map(({ line }) =>
    alert(context, {
      id: `difference_${line.id}`,
      severity: "critical",
      title: differenceTitle(line.label),
      explanation: `Actual less expected is ${spoken(minus(line.actual, line.expected), 2)} ${line.unit === "money" ? "USD" : line.unit === "kg" ? "KG" : "bales"}.`,
      href,
    })
  );
  for (const check of INTEGRITY_CHECKS) {
    const count = counts.get(check.id) ?? 0;
    if (count > 0 && check.severity === "critical")
      alerts.push(
        alert(context, {
          id: `check_${check.id}`,
          severity: "critical",
          title: check.label,
          explanation: `${spoken(count)} records. ${check.cause}.`,
          href,
        })
      );
  }
  return {
    kpis: [
      kpi("differences", "Reconciliation differences", dec(unexplained.length), {
        kind: "count",
        source: "recorded",
        note: "Unexplained lines, from Factory Reconciliation.",
        tone: unexplained.length > 0 ? "bad" : "good",
        href,
      }),
    ],
    alerts,
  };
}
