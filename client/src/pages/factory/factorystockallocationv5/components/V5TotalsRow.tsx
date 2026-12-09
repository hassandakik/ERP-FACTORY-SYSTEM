import { cn } from "@/lib/utils";
import type { useFactoryStockAllocationV5Model } from "../useFactoryStockAllocationV5Model";

type V5Totals = NonNullable<ReturnType<typeof useFactoryStockAllocationV5Model>["totals"]>;

function freeToPromiseTone(value: number) {
  if (value < 0) return "bg-destructive/10 text-destructive ring-destructive/30";
  if (value === 0) return "bg-muted text-muted-foreground ring-border";
  return "bg-green-500/10 text-green-700 dark:text-green-400 ring-green-500/30";
}

/** The sticky totals row under the V5 allocation table. */
export function V5TotalsRow({ totals, productCount }: { totals: V5Totals; productCount: number }) {
  return (
    <tr className="sticky bottom-0 z-10 border-t-2 bg-slate-100 text-xs font-semibold dark:bg-slate-800">
      <td className="sticky start-0 z-20 border-e bg-slate-100 px-4 py-3 dark:bg-slate-800">
        Totals <span className="font-normal text-muted-foreground">({productCount} products)</span>
      </td>
      <td className="border-e px-3 py-3 text-xs text-muted-foreground">Total</td>
      <td className="border-e px-2 py-3 text-center font-mono tabular-nums">
        <span className="text-green-700 dark:text-green-400">{totals.stockAvailable}</span>
      </td>
      <td className="border-e px-2 py-3 text-center font-mono tabular-nums text-amber-600 dark:text-amber-400">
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
