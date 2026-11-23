// Extracted from ./ContainerPlannerSavedPlans.tsx
import { Lock } from "lucide-react";
import { formatCount as formatQty } from "@/lib/formatNumber";
import type { PlanDetail } from "@/pages/factory/factorystockallocationv5/components/ContainerPlannerSavedPlansTypes";
import type { PlanLine } from "@/pages/factory/factorystockallocationv5/components/ContainerPlannerSavedPlansTypes";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { MoveSource } from "@/pages/factory/factorystockallocationv5/components/ContainerPlannerSavedPlansTypes";

export function ContainerPlannerSavedPlansSection3({
  detail,
  productRows,
  lineLookup,
  setMoveSource,
  setMoveQty,
}: {
  detail: PlanDetail;
  productRows: { articleCode: string; productName: string }[];
  lineLookup: Map<string, PlanLine>;
  setMoveSource: Dispatch<SetStateAction<MoveSource | null>>;
  setMoveQty: Dispatch<SetStateAction<string>>;
}) {
  return (
    <div className="overflow-auto rounded-lg border">
      <table className="w-full min-w-max border-collapse text-xs" data-testid="saved-container-plan-matrix">
        <thead>
          <tr className="bg-muted">
            <th className="sticky left-0 z-20 min-w-[220px] border-b border-r bg-muted px-3 py-2 text-left">Product</th>
            {detail.containers.map((container) => (
              <th key={container.id} className="min-w-[100px] border-b border-r px-2 py-2 text-right">
                <div className="flex items-center justify-end gap-1">
                  {container.isLocked && <Lock className="h-3 w-3 text-amber-600" />}
                  <span>{container.name}</span>
                </div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {productRows.map((product, rowIndex) => (
            <tr key={product.articleCode} className={rowIndex % 2 === 0 ? "bg-background" : "bg-muted/20"}>
              <td className="sticky left-0 z-10 border-b border-r bg-inherit px-3 py-2">
                <div className="font-medium">{product.productName}</div>
                <div className="font-mono text-[11px] text-muted-foreground">{product.articleCode}</div>
              </td>
              {detail.containers.map((container) => {
                const line = lineLookup.get(`${container.id}__${product.articleCode}`);
                const qty = line?.plannedQty ?? 0;
                return (
                  <td key={container.id} className="border-b border-r px-2 py-1 text-right font-mono tabular-nums">
                    {qty > 0 && !container.isLocked ? (
                      <button
                        type="button"
                        className="rounded-sm px-2 py-1 hover:bg-primary/10 hover:text-primary"
                        onClick={() => {
                          setMoveSource({
                            containerId: container.id,
                            containerName: container.name,
                            articleCode: product.articleCode,
                            productName: product.productName,
                            maxQty: qty,
                          });
                          setMoveQty(String(Math.min(qty, 1)));
                        }}
                        title="Move bales to another unlocked container"
                        data-testid={`button-move-${container.id}-${product.articleCode}`}
                      >
                        {formatQty(qty)}
                      </button>
                    ) : qty > 0 ? (
                      <span className={container.isLocked ? "text-amber-700 dark:text-amber-400" : undefined}>
                        {formatQty(qty)}
                      </span>
                    ) : (
                      <span className="text-muted-foreground/40">—</span>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="bg-muted font-semibold">
            <td className="sticky left-0 z-20 border-r bg-muted px-3 py-2">TOTAL</td>
            {detail.containers.map((container) => (
              <td key={container.id} className="border-r px-2 py-2 text-right font-mono tabular-nums">
                {formatQty(container.totalBales)}
              </td>
            ))}
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
