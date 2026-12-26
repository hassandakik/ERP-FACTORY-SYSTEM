import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
/**
 * ReverseAdvanceDialog — extracted from AdvancesView.tsx during the Phase 4 split.
 *
 * Props are the parent-scope bindings the block referenced; they were
 * discovered from compiler errors rather than guessed.
 */
import type { useAdvancesModel } from "../advances/useAdvancesModel";

type AdvancesModel = ReturnType<typeof useAdvancesModel>;
import { RotateCcw, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog } from "@/i18n/catalog/factory-payroll";

export function ReverseAdvanceDialog({
  reverseMutation,
  reverseTarget,
  setReverseTarget,
}: {
  reverseMutation: AdvancesModel["reverseMutation"];
  reverseTarget: AdvancesModel["reverseTarget"];
  setReverseTarget: AdvancesModel["setReverseTarget"];
}) {
  const { t, tNode } = useModuleTranslation(factoryPayrollCatalog);
  const fmt = useDisplayUsdFormatter();
  return (
    <Dialog open={!!reverseTarget} onOpenChange={(open) => !open && setReverseTarget(null)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("factory-payroll.reverseAdvance")}</DialogTitle>
          <DialogDescription>
            {tNode("factory-payroll.thisWillReverseThe", {
              fmt: <strong>{fmt(reverseTarget?.amount)}</strong>,
              workerName: <strong>{reverseTarget?.workerName}</strong>,
            })}
          </DialogDescription>
        </DialogHeader>
        <div className="rounded-md border border-warning-soft-border bg-warning-soft p-3 text-sm text-warning-soft-foreground">
          {t("factory-payroll.useThisOnlyIf")}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setReverseTarget(null)} data-testid="button-cancel-reverse">
            {t("factory-payroll.cancel")}
          </Button>
          <Button
            variant="default"
            className="bg-amber-600 text-white"
            onClick={() => reverseTarget && reverseMutation.mutate(reverseTarget.id)}
            disabled={reverseMutation.isPending}
            data-testid="button-confirm-reverse"
          >
            {reverseMutation.isPending ? (
              <>
                <Loader2 className="h-4 w-4 me-2 animate-spin" />
                {t("factory-payroll.reversing")}
              </>
            ) : (
              <>
                <RotateCcw className="h-4 w-4 me-2" />
                {t("factory-payroll.reverseAdvance")}
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
