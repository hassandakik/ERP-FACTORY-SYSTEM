import { CalendarDays, Package, Scale } from "lucide-react";
import type { ProductRow } from "../types";
import { fmtKg, fmtNum } from "../utils";
import { cn } from "@/lib/utils";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

interface PeriodOverviewCardProps {
  label: string;
  range: string;
  bales: number;
  kilograms: number;
  products: ProductRow[];
  tone: "blue" | "violet";
}

/**
 * Miniature bars represent actual product bale quantities within the selected
 * period, NOT a fabricated daily history or forecast.
 */
export function PeriodOverviewCard({ label, range, bales, kilograms, products, tone }: PeriodOverviewCardProps) {
  const { t, tNode } = useModuleTranslation(factoryProductionCatalog);
  const topProducts = products
    .filter((p) => p.qty > 0)
    .slice()
    .sort((a, b) => b.qty - a.qty)
    .slice(0, 15)
    .reverse();
  const max = Math.max(...topProducts.map((p) => p.qty), 1);
  const blue = tone === "blue";

  return (
    <article
      className={cn(
        "relative isolate min-w-0 overflow-hidden rounded-2xl border p-4 shadow-sm sm:p-5",
        blue
          ? "border-blue-500/25 bg-blue-50 dark:bg-[hsl(var(--factory-hue)_58%_15%)]  "
          : "border-violet-500/25 bg-blue-50 dark:bg-[hsl(var(--factory-hue)_39%_17%)]  "
      )}
    >
      <div
        className={cn(
          "pointer-events-none absolute -end-10 -top-10 h-36 w-36 rounded-full blur-3xl",
          blue ? "bg-blue-400/15" : "bg-violet-400/15"
        )}
      />
      <div className="relative flex min-w-0 items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2.5">
            <CalendarDaysSection blue={blue} />
            <div className="min-w-0">
              <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">{label}</h3>
              <p className="mt-0.5 truncate text-xs text-muted-foreground" title={range}>
                {range}
              </p>
            </div>
          </div>
          <p className="mt-5 text-3xl font-extrabold tracking-tight tabular-nums text-foreground dark:text-white sm:text-4xl">
            {fmtNum(bales)} <span className="text-xl font-semibold sm:text-2xl">{t("factory-production.bales3")}</span>
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm font-semibold text-foreground">
            <span className="inline-flex items-center gap-1.5">
              <Scale className="h-3.5 w-3.5 opacity-60" />
              {tNode("factory-production.kg10", { fmtKg: fmtKg(kilograms) })}
            </span>
          </div>
        </div>
        <div
          className="hidden w-36 shrink-0 self-end sm:block lg:w-44"
          aria-label={t("factory-production.topProductsByBale", { label: String(label) })}
        >
          {topProducts.length ? (
            <>
              <div className="flex h-24 items-end justify-end gap-[3px]">
                {topProducts.map((product, index) => (
                  <div
                    key={product.articleCode + "-" + index}
                    title={t("factory-production.bales4", {
                      productName: String(product.productName || product.articleCode),
                      fmtNum: String(fmtNum(product.qty)),
                    })}
                    className={cn(
                      "min-w-0 flex-1 rounded-t-[3px] shadow-[0_0_12px_hsl(var(--factory-hue)_91%_60%_/_0.1)]",
                      blue ? " bg-blue-700 " : " bg-blue-700 "
                    )}
                    style={{ height: Math.max(8, (product.qty / max) * 100) + "%" }}
                  />
                ))}
              </div>
              <p className="mt-1.5 text-end text-[10px] text-muted-foreground">
                {t("factory-production.topProductsByBales")}
              </p>
            </>
          ) : (
            <div className="flex h-24 flex-col items-center justify-center gap-2 text-xs text-muted-foreground">
              <Package className="h-6 w-6 opacity-40" />
              {t("factory-production.noProductData")}
            </div>
          )}
        </div>
      </div>
    </article>
  );
}

function CalendarDaysSection({ blue }: { blue: boolean }) {
  return (
    <span
      className={cn(
        "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl",
        blue
          ? "bg-blue-500/15 text-blue-600 dark:text-blue-300"
          : "bg-violet-500/15 text-violet-600 dark:text-violet-300"
      )}
    >
      <CalendarDays className="h-4 w-4" />
    </span>
  );
}
