import { cn } from "@/lib/utils";
import type { useFactoryStockAllocationV5Model } from "../useFactoryStockAllocationV5Model";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

type V5Totals = NonNullable<ReturnType<typeof useFactoryStockAllocationV5Model>["totals"]>;

function freeToPromiseTone(value: number) {
  if (value < 0) return "bg-destructive/10 text-destructive ring-destructive/30";
  if (value === 0) return "bg-muted text-muted-foreground ring-border";
  return "bg-success-soft text-success-soft-foreground ring-green-500/30";
}

/** The sticky totals row under the V5 allocation table. */
export function V5TotalsRow({ totals, productCount }: { totals: V5Totals; productCount: number }) {
  const { t, tNode } = useModuleTranslation(factorySalesCatalog);
  return (
    <tr className="sticky bottom-0 z-10 border-t-2 bg-muted text-xs font-semibold">
      <td className="sticky start-0 z-20 border-e bg-muted px-4 py-3">
        {tNode("factory-sales.totals2", {
          span: (
            <span className="font-normal text-muted-foreground">
              {tNode("factory-sales.products2", { productCount })}
            </span>
          ),
        })}
      </td>
      <td className="border-e px-3 py-3 text-xs text-muted-foreground">{t("factory-sales.total")}</td>
      <td className="border-e px-2 py-3 text-center font-mono tabular-nums">
        <span className="text-success-soft-foreground">{totals.stockAvailable}</span>
      </td>
      <td className="border-e px-2 py-3 text-center font-mono tabular-nums text-warning-soft-foreground">
        {totals.expectedToLoad}
      </td>
      <td className="border-e px-2 py-3 text-center font-mono tabular-nums text-blue-600 dark:text-blue-400">
        {totals.totalLoaded > 0 ? totals.totalLoaded : "—"}
      </td>
      <td className="border-e px-2 py-3 text-center">
        <span
          className={cn(
            "inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-bold font-mono tabular-nums ring-1",
            freeToPromiseTone(totals.freeToPromise)
          )}
        >
          {totals.freeToPromise > 0 ? `+${totals.freeToPromise}` : totals.freeToPromise}
        </span>
      </td>
      <td />
    </tr>
  );
}
