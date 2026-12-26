import { formatKg } from "@/lib/format";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type Dispatch,
  type SetStateAction,
} from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { ReportData, ProductionValuationMode } from "../types";
import { fmtMoney } from "../utils";
import { formatMoneyDisplay } from "@/lib/moneyDisplay";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog, factoryProductionText } from "@/i18n/catalog/factory-production";

type Formula = { label: string; formula: string; details: string[]; result: string };
// 20rem wide, never wider than a phone screen less its margins.
const FORMULA_POPOVER_CLASS = "w-[min(20rem,calc(100vw-2rem))] space-y-2 text-sm";
type ActiveFormula = { id: string; mode: "hover" | "pinned" } | null;
const FormulaContext = createContext<{
  active: ActiveFormula;
  setActive: Dispatch<SetStateAction<ActiveFormula>>;
} | null>(null);

export function ProductionSummaryFormulaScope({ children }: { children: ReactNode }) {
  const [active, setActive] = useState<ActiveFormula>(null);
  return <FormulaContext.Provider value={{ active, setActive }}>{children}</FormulaContext.Provider>;
}

function FormulaBreakdown({ formula }: { formula: Formula }) {
  const { tNode } = useModuleTranslation(factoryProductionCatalog);
  return (
    <>
      <div className="font-semibold">{tNode("factory-production.calculation", { label: formula.label })}</div>
      <div className="rounded-md bg-muted p-2 font-medium">{formula.formula}</div>
      <div className="max-h-48 space-y-1 overflow-y-auto text-muted-foreground">
        {formula.details.map((detail, index) => (
          <div key={index}>{detail}</div>
        ))}
      </div>
      <div className="border-t border-border pt-2 font-semibold tabular-nums">
        {tNode("factory-production.result", { result: formula.result })}
      </div>
    </>
  );
}

interface ProductionSummaryMetricProps {
  formula: Formula;
  testId: string;
  className: string;
  children: ReactNode;
}

function useHoverClose(close: () => void) {
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelHoverClose = () => {
    if (closeTimer.current !== null) clearTimeout(closeTimer.current);
    closeTimer.current = null;
  };
  useEffect(
    () => () => {
      if (closeTimer.current !== null) clearTimeout(closeTimer.current);
    },
    []
  );
  const scheduleHoverClose = () => {
    cancelHoverClose();
    closeTimer.current = setTimeout(() => {
      closeTimer.current = null;
      close();
    }, 150);
  };
  return { cancelHoverClose, scheduleHoverClose };
}

export function ProductionSummaryMetric({ formula, testId, className, children }: ProductionSummaryMetricProps) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const context = useContext(FormulaContext);
  if (!context) throw new Error(t("factory-production.productionsummarymetricRequire"));
  const { active, setActive } = context;
  const open = active?.id === testId;
  const { cancelHoverClose, scheduleHoverClose } = useHoverClose(() =>
    setActive((current) => (current?.id === testId && current.mode === "hover" ? null : current))
  );

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (!next) setActive((current) => (current?.id === testId ? null : current));
        else setActive({ id: testId, mode: "pinned" });
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          className={`${className} cursor-pointer hover:underline decoration-dotted underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary`}
          data-testid={testId}
          aria-label={t("factory-production.showCalculation", {
            label: String(formula.label),
            result: String(formula.result),
          })}
          onPointerEnter={(event) => {
            if (event.pointerType !== "mouse") return;
            cancelHoverClose();
            setActive((current) => (current?.mode === "pinned" ? current : { id: testId, mode: "hover" }));
          }}
          onPointerLeave={(event) => {
            if (event.pointerType === "mouse") scheduleHoverClose();
          }}
          onClick={(event) => {
            // Hover may already have opened the popover; the first click pins
            // it rather than letting Radix's default trigger toggle it shut.
            event.preventDefault();
            cancelHoverClose();
            setActive((current) =>
              current?.id === testId && current.mode === "pinned" ? null : { id: testId, mode: "pinned" }
            );
          }}
        >
          {children}
        </button>
      </PopoverTrigger>
      <PopoverContent
        aria-label={t("factory-production.calculation", { label: String(formula.label) })}
        data-testid={`${testId}-formula`}
        className={FORMULA_POPOVER_CLASS}
        onOpenAutoFocus={(event) => event.preventDefault()}
        onCloseAutoFocus={(event) => event.preventDefault()}
        onPointerEnter={cancelHoverClose}
        onPointerLeave={(event) => {
          if (event.pointerType === "mouse") scheduleHoverClose();
        }}
      >
        <FormulaBreakdown formula={formula} />
      </PopoverContent>
    </Popover>
  );
}

type SummaryMoneyFormatters = {
  money: (amount: number) => string;
  rate: (amount: number) => string;
};

const nativeSummaryFormatters: SummaryMoneyFormatters = {
  money: fmtMoney,
  rate: (amount) =>
    formatMoneyDisplay(amount, { currency: "USD", minimumFractionDigits: 0, maximumFractionDigits: 10 }),
};

/** Describe the existing report math; do not recompute or replace the server's financial results. */
function productValueLine(row: ReportData["production"]["byProduct"][number], money: SummaryMoneyFormatters["money"]) {
  const breakdown =
    Math.abs(row.qty * row.pricePerBale - row.totalValue) < 0.005
      ? `${row.qty} × ${money(row.pricePerBale)} = ${money(row.totalValue)}`
      : factoryProductionText("factory-production.balesSumOfIndividual", {
          qty: String(row.qty),
          total: money(row.totalValue),
        });
  return `${row.articleCode} — ${row.productName}: ${breakdown}`;
}

export function getProductionSummaryFormulas(
  data: ReportData | undefined | null,
  valuationMode: ProductionValuationMode,
  profitValue: number,
  marginPct: number,
  { money, rate }: SummaryMoneyFormatters = nativeSummaryFormatters
) {
  const valueLabel =
    valuationMode === "selling"
      ? factoryProductionText("factory-production.sellingValue")
      : factoryProductionText("factory-production.costValue");
  const selectedPrice =
    valuationMode === "selling"
      ? factoryProductionText("factory-production.sellingPrice")
      : factoryProductionText("factory-production.productionCostPrice");
  const productionValue = data?.summary.productionValue ?? 0;
  const weightCost = data?.summary.weightCost ?? data?.summary.batchCost ?? 0;
  const baleKg = data?.production.totalWeightKg ?? 0;
  const wasteKg = data?.wipersGarbage.totalWeightKg ?? 0;
  const producedKg = baleKg + wasteKg;
  // The balance snapshot exposes the same cumulative rate used by the
  // server's weight-cost math. Do not substitute the period or running rate.
  const cumulativeRate = data?.balanceOnTable?.costPerKg;
  const rateLabel =
    cumulativeRate == null ? factoryProductionText("factory-production.unavailable") : `${rate(cumulativeRate)}/kg`;
  const formulas: Record<"value" | "weightCost" | "profit" | "margin", Formula> = {
    value: {
      label: valueLabel,
      formula: factoryProductionText("factory-production.sumOfCataloguePer", { selectedPrice: String(selectedPrice) }),
      details: [
        factoryProductionText("factory-production.regularBalesWipersAnd", {
          totalBales: String(data?.production.totalBales ?? 0),
        }),
        ...(data?.production.byProduct ?? []).map((row) => productValueLine(row, money)),
      ],
      result: money(productionValue),
    },
    weightCost: {
      label: factoryProductionText("factory-production.weightCost"),
      formula: factoryProductionText("factory-production.totalProductionWeightHistorica"),
      details: [
        factoryProductionText("factory-production.productionWeight", {
          baleKg: String(formatKg(baleKg)),
          wasteKg: String(formatKg(wasteKg)),
          producedKg: String(formatKg(producedKg)),
        }),
        factoryProductionText("factory-production.cumulativeRateTotalHistorical"),
        factoryProductionText("factory-production.cumulativeRate2", { rateLabel: String(rateLabel) }),
        `${formatKg(producedKg)} × ${rateLabel} ≈ ${money(weightCost)}`,
        factoryProductionText("factory-production.includesWipersAndGarbage"),
      ],
      result: money(weightCost),
    },
    profit: {
      label: factoryProductionText("factory-production.profit"),
      formula: factoryProductionText("factory-production.weightCost2", { valueLabel: String(valueLabel) }),
      details: [
        `${valueLabel}: ${money(productionValue)}`,
        factoryProductionText("factory-production.weightCost3", { money: String(money(weightCost)) }),
        `${money(productionValue)} − ${money(weightCost)} ≈ ${money(profitValue)}`,
        factoryProductionText("factory-production.calculatedOnTheServer"),
      ],
      result: money(profitValue),
    },
    margin: {
      label: factoryProductionText("factory-production.margin"),
      formula: factoryProductionText("factory-production.profit100", { valueLabel: String(valueLabel) }),
      details:
        productionValue > 0
          ? [
              `${money(profitValue)} ÷ ${money(productionValue)} × 100 ≈ ${marginPct.toFixed(1)}%`,
              factoryProductionText("factory-production.usesUnroundedProfitAnd"),
            ]
          : [
              factoryProductionText("factory-production.whenIsZeroOr", {
                valueLabel: String(valueLabel.toLowerCase()),
              }),
            ],
      result: `${marginPct.toFixed(1)}%`,
    },
  };
  return { ...formulas, ...productionWeightFormulas(data, { baleKg, wasteKg, producedKg }) };
}

function productionWeightFormulas(
  data: ReportData | undefined | null,
  { baleKg, wasteKg, producedKg }: { baleKg: number; wasteKg: number; producedKg: number }
): Record<"productions" | "batches" | "total", Formula> {
  const originalKg = data?.rawMaterial.totalWeightKg ?? 0;
  return {
    productions: {
      label: factoryProductionText("factory-production.productions"),
      formula: factoryProductionText("factory-production.regularBaleWeightWipers"),
      details: [
        factoryProductionText("factory-production.regularBales", { baleKg: String(formatKg(baleKg)) }),
        factoryProductionText("factory-production.wipersGarbage", { wasteKg: String(formatKg(wasteKg)) }),
        `${formatKg(baleKg)} + ${formatKg(wasteKg)} = ${formatKg(producedKg)}`,
      ],
      result: formatKg(producedKg),
    },
    batches: {
      label: factoryProductionText("factory-production.originalBatches"),
      formula: factoryProductionText("factory-production.sumOfOriginalMix"),
      details: [
        factoryProductionText("factory-production.originalBatches2", {
          totalBatches: String(data?.rawMaterial.totalBatches ?? 0),
        }),
        ...(data?.rawMaterial.batches ?? []).map(
          (batch) => `${batch.batchCode}: ${formatKg(Number(batch.totalWeightKg))}`
        ),
      ],
      result: formatKg(originalKg),
    },
    total: {
      label: factoryProductionText("factory-production.total"),
      formula: factoryProductionText("factory-production.productionsOriginalBatches"),
      details: [`${formatKg(producedKg)} − ${formatKg(originalKg)} = ${formatKg(producedKg - originalKg)}`],
      result: formatKg(producedKg - originalKg),
    },
  };
}
