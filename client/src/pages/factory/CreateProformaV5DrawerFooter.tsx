// Extracted from ./CreateProformaV5Drawer.tsx
import { Button } from "@/components/ui/button";
import { AlertTriangle, Save, Loader2 } from "lucide-react";
import type { UseMutationResult } from "@tanstack/react-query";
import type { ClientErrorLike } from "@/lib/clientError";
import { formatNumber } from "@/lib/format/numbers";

export function CreateProformaV5DrawerFooter({
  filledLines,
  totalQty,
  totalKg,
  sendToLoading,
  n,
  totalExpected,
  warningCount,
  onClose,
  handleSubmit,
  createMutation,
}: {
  filledLines: number;
  totalQty: number;
  totalKg: number;
  sendToLoading: boolean;
  n: number;
  totalExpected: number;
  warningCount: number;
  onClose: () => void;
  handleSubmit: () => void;
  createMutation: UseMutationResult<Response, ClientErrorLike, object, unknown>;
}) {
  return (
    <div className="mx-3 mt-3 flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-card/90 px-4 py-3 shadow-sm sm:mx-5">
      <div className="flex items-center gap-4 text-xs text-muted-foreground flex-wrap">
        <span>
          <span className="font-semibold text-foreground">{filledLines}</span> line{filledLines !== 1 ? "s" : ""}
        </span>
        <span>
          <span className="font-semibold text-foreground">{totalQty}</span> bales/container
        </span>
        {totalKg > 0 && (
          <span>
            <span className="font-semibold text-foreground">
              {formatNumber(totalKg, { maximumFractionDigits: 1 })}
            </span>{" "}
            kg
          </span>
        )}
        {sendToLoading && n > 0 && (
          <span className="text-amber-600 dark:text-amber-400">
            <span className="font-semibold">{totalExpected}</span> total expected ({n} container{n !== 1 ? "s" : ""})
          </span>
        )}
        {warningCount > 0 && (
          <span className="flex items-center gap-1 text-destructive">
            <AlertTriangle className="h-3 w-3" />
            {warningCount} product{warningCount !== 1 ? "s" : ""} with shortage
          </span>
        )}
        <span className="text-[11px] text-muted-foreground/60">Ctrl/⌘+S to save</span>
      </div>
      <div className="flex items-center gap-2">
        <Button variant="outline" size="default" onClick={onClose} data-testid="button-v5-cancel-proforma">
          Cancel
        </Button>
        <Button
          size="default"
          onClick={handleSubmit}
          disabled={createMutation.isPending}
          data-testid="button-v5-create-proforma-submit"
          className="bg-violet-600 text-white hover:bg-violet-700"
        >
          {createMutation.isPending ? (
            <>
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              Creating…
            </>
          ) : (
            <>
              <Save className="h-4 w-4 mr-2" />
              {sendToLoading ? `Create + ${n} Container${n !== 1 ? "s" : ""}` : "Create Proforma"}
            </>
          )}
        </Button>
      </div>
    </div>
  );
}
