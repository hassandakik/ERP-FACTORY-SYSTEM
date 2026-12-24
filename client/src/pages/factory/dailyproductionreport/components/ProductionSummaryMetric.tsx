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
  return (
    <>
      <div className="font-semibold">{formula.label} calculation</div>
      <div className="rounded-md bg-muted p-2 font-medium">{formula.formula}</div>
      <div className="max-h-48 space-y-1 overflow-y-auto text-muted-foreground">
        {formula.details.map((detail, index) => (
          <div key={index}>{detail}</div>
        ))}
      </div>
      <div className="border-t border-border pt-2 font-semibold tabular-nums">Result: {formula.result}</div>
    </>
  );
}

export function ProductionSummaryMetric({
  formula,
  testId,
  className,
  children,
}: {
  formula: Formula;
  testId: string;
  className: string;
  children: ReactNode;
}) {
  const context = useContext(FormulaContext);
  if (!context) throw new Error("ProductionSummaryMetric requires ProductionSummaryFormulaScope");
  const { active, setActive } = context;
  const open = active?.id === testId;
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
      setActive((current) => (current?.id === testId && current.mode === "hover" ? null : current));
    }, 150);
  };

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
          aria-label={`${formula.label}: ${formula.result}. Show calculation`}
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
        aria-label={`${formula.label} calculation`}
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
export function getProductionSummaryFormulas(
  data: ReportData | undefined | null,
  valuationMode: ProductionValuationMode,
  profitValue: number,
  marginPct: number,
  { money, rate }: SummaryMoneyFormatters = nativeSummaryFormatters
) {
  const valueLabel = valuationMode === "selling" ? "Selling Value" : "Cost Value";
  const selectedPrice = valuationMode === "selling" ? "selling price" : "production cost price";
  const productionValue = data?.summary.productionValue ?? 0;
  const weightCost = data?.summary.weightCost ?? data?.summary.batchCost ?? 0;
  const baleKg = data?.production.totalWeightKg ?? 0;
  const wasteKg = data?.wipersGarbage.totalWeightKg ?? 0;
  const producedKg = baleKg + wasteKg;
  // The balance snapshot exposes the same cumulative rate used by the
  // server's weight-cost math. Do not substitute the period or running rate.
  const cumulativeRate = data?.balanceOnTable?.costPerKg;
  const rateLabel = cumulativeRate == null ? "Unavailable" : `${rate(cumulativeRate)}/kg`;
  const formulas: Record<"value" | "weightCost" | "profit" | "margin", Formula> = {
    value: {
      label: valueLabel,
      formula: `Sum of catalogue ${selectedPrice} per regular bale (not per kg)`,
      details: [
        `Regular bales: ${data?.production.totalBales ?? 0}. Wipers and garbage excluded.`,
        ...(data?.production.byProduct ?? []).map((row) => {
          const breakdown =
            Math.abs(row.qty * row.pricePerBale - row.totalValue) < 0.005
              ? `${row.qty} × ${money(row.pricePerBale)} = ${money(row.totalValue)}`
              : `${row.qty} bales, sum of individual prices = ${money(row.totalValue)}`;
          return `${row.articleCode} — ${row.productName}: ${breakdown}`;
        }),
      ],
      result: money(productionValue),
    },
    weightCost: {
      label: "Weight Cost",
      formula: "Total production weight × historical cumulative batch rate",
      details: [
        `Production weight: ${formatKg(baleKg)} + ${formatKg(wasteKg)} = ${formatKg(producedKg)}`,
        "Cumulative rate = total historical original batch cost ÷ total historical original batch weight through the report end date.",
        `Cumulative rate: ${rateLabel}`,
        `${formatKg(producedKg)} × ${rateLabel} ≈ ${money(weightCost)}`,
        "Includes wipers and garbage. Uses the full rate before rounding the result to cents.",
      ],
      result: money(weightCost),
    },
    profit: {
      label: "Profit",
      formula: `${valueLabel} − Weight Cost`,
      details: [
        `${valueLabel}: ${money(productionValue)}`,
        `Weight Cost: ${money(weightCost)}`,
        `${money(productionValue)} − ${money(weightCost)} ≈ ${money(profitValue)}`,
        "Calculated on the server before rounding to cents.",
      ],
      result: money(profitValue),
    },
    margin: {
      label: "Margin",
      formula: `Profit ÷ ${valueLabel} × 100`,
      details:
        productionValue > 0
          ? [
              `${money(profitValue)} ÷ ${money(productionValue)} × 100 ≈ ${marginPct.toFixed(1)}%`,
              "Uses unrounded profit and production value; displayed to one decimal place.",
            ]
          : [`When ${valueLabel.toLowerCase()} is zero or negative, the report returns 0%.`],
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
      label: "Productions",
      formula: "Regular bale weight + Wipers & Garbage weight",
      details: [
        `Regular bales: ${formatKg(baleKg)}`,
        `Wipers & Garbage: ${formatKg(wasteKg)}`,
        `${formatKg(baleKg)} + ${formatKg(wasteKg)} = ${formatKg(producedKg)}`,
      ],
      result: formatKg(producedKg),
    },
    batches: {
      label: "Original Batches",
      formula: "Sum of original mix batch weights in the selected period",
      details: [
        `Original batches: ${data?.rawMaterial.totalBatches ?? 0}`,
        ...(data?.rawMaterial.batches ?? []).map(
          (batch) => `${batch.batchCode}: ${formatKg(Number(batch.totalWeightKg))}`
        ),
      ],
      result: formatKg(originalKg),
    },
    total: {
      label: "Total",
      formula: "Productions − Original Batches",
      details: [`${formatKg(producedKg)} − ${formatKg(originalKg)} = ${formatKg(producedKg - originalKg)}`],
      result: formatKg(producedKg - originalKg),
    },
  };
}
