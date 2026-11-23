// Extracted from ./CreateProformaDrawer.tsx
import { Input } from "@/components/ui/input";
import { AlertTriangle } from "lucide-react";
import { cn } from "@/lib/utils";
import type { useCreateProformaDrawerModel } from "./CreateProformaDrawerModel";

export function CreateProformaDrawerSection2({ m }: { m: ReturnType<typeof useCreateProformaDrawerModel> }) {
  return (
    <div className="flex-1 overflow-auto">
      <table className="w-full text-sm border-collapse min-w-max">
        <thead>
          <tr className="bg-muted sticky top-0 z-30">
            <th className="text-left px-3 py-2 font-medium border-b border-r whitespace-nowrap min-w-[200px] sticky left-0 bg-muted z-20">
              Product
            </th>
            <th className="text-right px-3 py-2 font-medium border-b border-r whitespace-nowrap min-w-[72px]">
              On Hand
            </th>
            <th className="text-right px-3 py-2 font-medium border-b border-r whitespace-nowrap min-w-[80px] text-amber-600 dark:text-amber-400">
              Reserved
            </th>
            <th className="text-right px-3 py-2 font-medium border-b border-r whitespace-nowrap min-w-[85px] text-blue-600 dark:text-blue-400">
              In Loading
            </th>
            <th className="text-right px-3 py-2 font-medium border-b border-r whitespace-nowrap min-w-[95px] text-green-700 dark:text-green-400">
              Free to Promise
            </th>
            <th className="text-center px-3 py-2 font-medium border-b border-r whitespace-nowrap min-w-[110px]">Qty</th>
            <th className="text-right px-3 py-2 font-medium border-b border-r whitespace-nowrap min-w-[90px] text-muted-foreground">
              Total KG
            </th>
            <th className="text-center px-3 py-2 font-medium border-b whitespace-nowrap min-w-[130px]">Price</th>
          </tr>
        </thead>
        <tbody>
          {m.visibleRows.map((row, idx) => {
            const rawVal = m.quantities[row.articleCode] ?? "";
            const parsed = parseInt(rawVal);
            const qty = isNaN(parsed) ? 0 : parsed;
            const overFtp = qty > 0 && qty > row.freeToPromise;
            const overBy = qty - row.freeToPromise;
            const hasError = !!m.errors[`qty_${row.articleCode}`];
            const product = m.map.get(row.articleCode);
            const weightPerBale = parseFloat(product?.weightPerBaleKg || "0");
            const totalRowKg = qty > 0 && weightPerBale > 0 ? qty * weightPerBale : null;

            return (
              <tr
                key={row.articleCode}
                className={cn(
                  "border-b transition-colors",
                  idx % 2 === 0 ? "bg-background" : "bg-muted/20",
                  qty > 0 && "bg-blue-50/30 dark:bg-blue-950/20"
                )}
                data-testid={`row-create-${row.articleCode}`}
              >
                {/* Product */}
                <td className="px-3 py-1.5 border-r sticky left-0 bg-inherit z-10">
                  <div className="font-medium truncate max-w-[220px] text-xs leading-tight" title={row.displayName}>
                    {row.displayName}
                  </div>
                  {row.displayName !== row.articleCode && (
                    <div className="text-[11px] text-muted-foreground font-mono">{row.articleCode}</div>
                  )}
                </td>

                {/* On Hand */}
                <td className="px-3 py-1.5 border-r text-right font-mono tabular-nums text-xs">{row.onHand}</td>

                {/* Reserved */}
                <td
                  className={cn(
                    "px-3 py-1.5 border-r text-right font-mono tabular-nums text-xs",
                    row.reservedNotYetLoaded > 0 && "text-amber-600 dark:text-amber-400"
                  )}
                >
                  {row.reservedNotYetLoaded > 0 ? (
                    row.reservedNotYetLoaded
                  ) : (
                    <span className="text-muted-foreground/40">—</span>
                  )}
                </td>

                {/* In Loading */}
                <td
                  className={cn(
                    "px-3 py-1.5 border-r text-right font-mono tabular-nums text-xs",
                    row.inLoading > 0 && "text-blue-600 dark:text-blue-400"
                  )}
                >
                  {row.inLoading > 0 ? row.inLoading : <span className="text-muted-foreground/40">—</span>}
                </td>

                {/* FTP */}
                <td
                  className={cn(
                    "px-3 py-1.5 border-r text-right font-mono tabular-nums text-xs font-semibold",
                    row.freeToPromise > 0
                      ? "text-green-700 dark:text-green-400"
                      : row.freeToPromise === 0
                        ? "text-muted-foreground"
                        : "text-destructive"
                  )}
                >
                  {row.freeToPromise}
                </td>

                {/* Qty */}
                <td className="px-2 py-1 border-r">
                  <div className="flex flex-col gap-0.5 items-center">
                    <Input
                      ref={(el) => {
                        m.qtyRefs.current[idx] = el;
                      }}
                      type="number"
                      min={0}
                      value={rawVal}
                      onChange={(e) => m.handleQtyChange(row.articleCode, e.target.value)}
                      onKeyDown={(e) => m.handleQtyKeyDown(e, idx)}
                      onFocus={(e) => e.target.select()}
                      placeholder="0"
                      className={cn(
                        "h-7 text-center text-xs font-mono w-20 px-1 tabular-nums",
                        hasError && "border-destructive",
                        overFtp && !hasError && "border-amber-400 dark:border-amber-500",
                        qty > 0 && !overFtp && !hasError && "border-blue-400 dark:border-blue-500"
                      )}
                      data-testid={`input-qty-${row.articleCode}`}
                    />
                    {hasError && (
                      <span className="text-[11px] text-destructive">{m.errors[`qty_${row.articleCode}`]}</span>
                    )}
                    {overFtp && !hasError && (
                      <span className="text-[11px] text-amber-600 dark:text-amber-400 flex items-center gap-0.5 whitespace-nowrap">
                        <AlertTriangle className="h-2.5 w-2.5" />+{overBy} over FTP
                      </span>
                    )}
                  </div>
                </td>

                {/* Total KG */}
                <td className="px-3 py-1.5 border-r text-right font-mono tabular-nums text-xs text-muted-foreground">
                  {totalRowKg != null ? (
                    <span className="text-foreground font-medium">
                      {totalRowKg.toLocaleString(undefined, { maximumFractionDigits: 1 })} kg
                    </span>
                  ) : (
                    <span className="text-muted-foreground/40">—</span>
                  )}
                </td>

                {/* Price (selling or production, depending on which Apply button was used) */}
                <td className="px-2 py-1">
                  <Input
                    type="number"
                    min={0}
                    step="0.01"
                    value={m.sellingPrices[row.articleCode] ?? ""}
                    onChange={(e) => m.setSellingPrices((prev) => ({ ...prev, [row.articleCode]: e.target.value }))}
                    onFocus={(e) => e.target.select()}
                    placeholder="0.00"
                    className="h-7 text-right text-xs font-mono w-24 px-2 tabular-nums"
                    data-testid={`input-price-${row.articleCode}`}
                  />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
