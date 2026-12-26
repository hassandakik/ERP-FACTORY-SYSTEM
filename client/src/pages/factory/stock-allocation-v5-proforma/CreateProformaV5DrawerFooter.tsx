// Extracted from ./CreateProformaV5Drawer.tsx
import { Button } from "@/components/ui/button";
import { AlertTriangle, Save, Loader2 } from "lucide-react";
import type { UseMutationResult } from "@tanstack/react-query";
import type { ClientErrorLike } from "@/lib/clientError";
import { formatNumber } from "@/lib/format/numbers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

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
  const { t, tNode } = useModuleTranslation(factorySalesCatalog);
  return (
    <div className="mx-3 mt-3 flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-card/90 px-4 py-3 shadow-sm sm:mx-5">
      <div className="flex items-center gap-4 text-xs text-muted-foreground flex-wrap">
        <Lines2Section filledLines={filledLines} />
        <span>
          <span className="font-semibold text-foreground">{totalQty}</span> bales/container
        </span>
        {totalKg > 0 && <Kg2Section totalKg={totalKg} />}
        {sendToLoading && n > 0 && (
          <span className="text-warning-soft-foreground">
            {tNode("factory-sales.totalExpectedContainers", {
              count: Number(n),
              totalExpected: <span className="font-semibold">{totalExpected}</span>,
              n,
            })}
          </span>
        )}
        {warningCount > 0 && (
          <span className="flex items-center gap-1 text-destructive">
            <AlertTriangle className="h-3 w-3" />
            {tNode("factory-sales.productsWithShortage", { count: Number(warningCount), warningCount })}
          </span>
        )}
        <span className="text-[11px] text-muted-foreground/60">{t("factory-sales.ctrlSToSave")}</span>
      </div>
      <div className="flex items-center gap-2">
        <Button variant="outline" size="default" onClick={onClose} data-testid="button-v5-cancel-proforma">
          {t("factory-sales.cancel")}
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
              <Loader2 className="h-4 w-4 me-2 animate-spin" />
              {t("factory-sales.creating2")}
            </>
          ) : (
            <>
              <Save className="h-4 w-4 me-2" />
              {sendToLoading
                ? t("factory-sales.createContainers", { count: Number(n), n: String(n) })
                : t("factory-sales.createProforma")}
            </>
          )}
        </Button>
      </div>
    </div>
  );
}

function Kg2Section({ totalKg }: { totalKg: number }) {
  const { tNode } = useModuleTranslation(factorySalesCatalog);
  return (
    <span>
      {tNode("factory-sales.kg2", {
        totalKg: (
          <span className="font-semibold text-foreground">{formatNumber(totalKg, { maximumFractionDigits: 1 })}</span>
        ),
      })}
    </span>
  );
}

function Lines2Section({ filledLines }: { filledLines: number }) {
  const { tNode } = useModuleTranslation(factorySalesCatalog);
  return (
    <span>
      {tNode("factory-sales.lines2", {
        count: Number(filledLines),
        filledLines: <span className="font-semibold text-foreground">{filledLines}</span>,
      })}
    </span>
  );
}
