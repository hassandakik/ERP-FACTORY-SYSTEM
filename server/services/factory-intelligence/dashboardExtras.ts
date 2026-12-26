/** Owner Control Dashboard: figures and alerts of the other features, for the ones that are switched on. */
import { loadAging } from "./agingReport";
import { isDead, loadStockItems } from "./deadStockReport";
import { dec, minus, percentOf, spoken } from "./decimal";
import { countChecks } from "./integrityChecks";
import { INTEGRITY_CHECKS } from "./integrityCatalog";
import { loadProfitModel } from "./profitModel";
import { kpi, profitTone } from "./reportBuilder";
import { loadSummary } from "./reconciliationSummary";
import { type ReportContext } from "./reportContext";
import { routeOf, type Extra, alert } from "./dashboardFloor";

export async function profitExtra(context: ReportContext): Promise<Extra> {
  const { totals } = await loadProfitModel(context);
  // The same profit as the page this links to: value minus the material inside the bales.
  const profit = minus(totals.value, totals.materialCost);
  const margin = percentOf(profit, totals.value);
  const href = routeOf("live-profit");
  return {
    kpis: [
      kpi("profit", "Profit", profit, {
        kind: "money",
        source: "estimated",
        note: "Value minus Material.",
        tone: profitTone(profit),
        href,
      }),
      kpi("margin", "Estimated margin", margin, {
        kind: "percent",
        source: "estimated",
        note: "Profit ÷ production value.",
        tone: profitTone(margin),
        href,
      }),
    ],
    alerts: [],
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
