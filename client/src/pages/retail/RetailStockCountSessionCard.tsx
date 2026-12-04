// Extracted from ./RetailStockCount.tsx
import { Lock, Play, RotateCcw, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { LINE_STATUS_LABELS, STATUS_LABELS, lineStatusClass, statusClass } from "./useRetailStockCountState";
import { RetailStockCountSection } from "./RetailStockCountCardSection";
import type { RetailStockCountSession } from "@/pages/pos/retailTypes";
import type { UseMutationResult } from "@tanstack/react-query";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { RefObject } from "react";
import type { RetailStockCountSessionLine } from "@/pages/pos/retailTypes";

const COUNT_INPUT = { type: "number", min: "0", step: "1", "aria-label": "Counted" } as const;
const RECOUNT_CHECKBOX = { type: "checkbox", "aria-label": "Recount" } as const;

export function RetailStockCountSessionCard({
  session,
  canChangeCounts,
  transitionMutation,
  setFinalizeOpen,
  canCount,
  scanMutation,
  scanRef,
  scanText,
  setScanText,
  lines,
  lineMutation,
}: {
  session: RetailStockCountSession;
  canChangeCounts: boolean;
  transitionMutation: UseMutationResult<
    { session: RetailStockCountSession },
    Error,
    { action: "start" | "review" | "recount" | "cancel" },
    unknown
  >;
  setFinalizeOpen: Dispatch<SetStateAction<boolean>>;
  canCount: boolean;
  scanMutation: UseMutationResult<{ session: RetailStockCountSession }, Error, string, unknown>;
  scanRef: RefObject<HTMLInputElement | null>;
  scanText: string;
  setScanText: Dispatch<SetStateAction<string>>;
  lines: RetailStockCountSessionLine[];
  lineMutation: UseMutationResult<
    RetailStockCountSession,
    Error,
    { line: RetailStockCountSessionLine; countedQuantity?: number; recountRequired?: boolean; notes?: string },
    unknown
  >;
}) {
  return (
    <Card>
      <CardHeader className="space-y-3 pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-lg">
            <span data-no-translate>{session.code}</span>
            <span className={cn("rounded-full px-2 py-0.5 text-xs font-normal", statusClass(session.status))}>
              {STATUS_LABELS[session.status] ?? session.status}
            </span>
          </CardTitle>
          <div className="flex flex-wrap gap-2">
            {canChangeCounts && session.status === "draft" && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => transitionMutation.mutate({ action: "start" })}
                data-testid="stock-count-start"
              >
                <Play className="mr-1 h-3.5 w-3.5" /> Start counting
              </Button>
            )}
            {canChangeCounts && session.status === "counting" && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => transitionMutation.mutate({ action: "review" })}
                data-testid="stock-count-review"
              >
                Send to review
              </Button>
            )}
            {canChangeCounts && (session.status === "review" || session.status === "counting") && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => transitionMutation.mutate({ action: "recount" })}
                data-testid="stock-count-recount"
              >
                <RotateCcw className="mr-1 h-3.5 w-3.5" /> Recount flagged
              </Button>
            )}
            {canChangeCounts && session.status !== "finalized" && session.status !== "canceled" && (
              <>
                <Button size="sm" onClick={() => setFinalizeOpen(true)} data-testid="stock-count-finalize-open">
                  <Lock className="mr-1 h-3.5 w-3.5" /> Finalize
                </Button>
                <Button size="sm" variant="ghost" onClick={() => transitionMutation.mutate({ action: "cancel" })}>
                  <Undo2 className="mr-1 h-3.5 w-3.5" /> Cancel
                </Button>
              </>
            )}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
          <div className="rounded-sm border p-2">
            <div className="text-muted-foreground">Lines</div>
            <strong>{session.lineCount}</strong>
          </div>
          <div className="rounded-sm border p-2">
            <div className="text-muted-foreground">Counted</div>
            <strong>
              {session.countedLineCount}
              {session.uncountedLineCount > 0 ? ` · ${session.uncountedLineCount} uncounted` : ""}
            </strong>
          </div>
          <div className="rounded-sm border p-2">
            <div className="text-muted-foreground">Variance</div>
            <strong className={session.varianceQuantityTotal !== 0 ? "text-amber-700 dark:text-amber-400" : ""}>
              {session.varianceQuantityTotal} · {session.varianceValueTotal}
            </strong>
          </div>
          <div className="rounded-sm border p-2">
            <div className="text-muted-foreground">Unexpected</div>
            <strong>{session.unexpectedLineCount}</strong>
          </div>
        </div>
        {canCount && (
          <RetailStockCountSection
            scanMutation={scanMutation}
            scanRef={scanRef}
            scanText={scanText}
            setScanText={setScanText}
          />
        )}
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs uppercase text-muted-foreground">
                <th className="p-2">Product</th>
                <th className="p-2">Color</th>
                <th className="p-2">Size</th>
                <th className="p-2">Barcode</th>
                <th className="p-2 text-right">Expected</th>
                <th className="p-2 text-right">Counted</th>
                <th className="p-2 text-right">Difference</th>
                <th className="p-2">Status</th>
                <th className="p-2">Notes</th>
                <th className="p-2">Recount</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((line) => {
                const difference =
                  line.countedQuantity === null
                    ? null
                    : Number((line.countedQuantity - line.expectedQuantity).toFixed(6));
                return (
                  <tr key={line.id} className="border-b last:border-0" data-testid="stock-count-line">
                    <td className="p-2" data-no-translate>
                      <div className="font-medium">{line.name}</div>
                      <div className="text-xs text-muted-foreground">
                        {line.brand} · {line.code}
                      </div>
                    </td>
                    <td className="p-2" data-no-translate>
                      {line.color}
                    </td>
                    <td className="p-2" data-no-translate>
                      {line.size}
                    </td>
                    <td className="p-2 text-xs" data-no-translate>
                      {line.barcode}
                    </td>
                    <td className="p-2 text-right">{line.expectedQuantity}</td>
                    <td className="p-2 text-right">
                      {canCount ? (
                        <Input
                          {...COUNT_INPUT}
                          defaultValue={line.countedQuantity ?? ""}
                          className="h-8 w-24 text-right"
                          onBlur={(event) => {
                            const raw = event.target.value;
                            if (raw === "") return;
                            const value = Number(raw);
                            if (!Number.isFinite(value) || value < 0) return;
                            if (value === line.countedQuantity) return;
                            lineMutation.mutate({ line, countedQuantity: value });
                          }}
                          data-testid="stock-count-line-quantity"
                        />
                      ) : (
                        (line.countedQuantity ?? "—")
                      )}
                    </td>
                    <td className={cn("p-2 text-right", difference ? "font-medium" : "")}>
                      {difference === null ? "—" : difference > 0 ? `+${difference}` : difference}
                    </td>
                    <td className={cn("p-2", lineStatusClass(line.status))}>
                      {LINE_STATUS_LABELS[line.status]}
                      {line.recountRequired && <span className="ml-1 text-xs">· recount</span>}
                    </td>
                    <td className="p-2 text-xs text-muted-foreground" data-no-translate>
                      {line.notes ?? ""}
                    </td>
                    <td className="p-2">
                      <input
                        {...RECOUNT_CHECKBOX}
                        checked={line.recountRequired}
                        disabled={!canChangeCounts || session.status === "finalized" || session.status === "canceled"}
                        onChange={(event) => lineMutation.mutate({ line, recountRequired: event.target.checked })}
                        data-testid="stock-count-line-recount"
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {!lines.length && (
          <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
            No lines yet — send the draft into counting to snapshot expected quantities.
          </div>
        )}
        {session.status === "finalized" && (
          <div className="rounded-lg border bg-muted/30 p-3 text-sm" data-testid="stock-count-finalized">
            Finalized {session.finalizedAt ? new Date(session.finalizedAt).toLocaleString() : ""} ·{" "}
            {session.movementCount ?? session.countedLineCount} movements written to the ledger
            {session.varianceLineCount ? ` · ${session.varianceLineCount} variance lines` : ""}.
          </div>
        )}
      </CardContent>
    </Card>
  );
}
