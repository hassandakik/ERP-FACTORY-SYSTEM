/**
 * Mobile cart for the Factory POS page: one card per line, the "tap to add"
 * row and the running summary.
 *
 * Split out of FactoryPOS.tsx unchanged; the summary still shows the struck
 * gross total alongside the net when deductions exist.
 */
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatNum } from "./utils";
import type { FactoryPosModel } from "./useFactoryPosModel";
import { activationProps } from "@/lib/keyboardActivation";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

export function FactoryPosMobileCart({ model }: { model: FactoryPosModel }) {
  const { t, tNode } = useModuleTranslation(factorySalesCatalog);
  const { ccPrefix, validRows, totalQty, totalWeight, total, netTotal, totalExpenseAmount } = model;
  return (
    <div className="md:hidden space-y-1 pb-36">
      {model.rows.map((row, idx) =>
        row.productId ? <FactoryPosMobileRowCard key={row.id} model={model} row={row} idx={idx} /> : null
      )}

      {/* Tap to add item */}
      <button
        type="button"
        className="w-full rounded-xl border border-dashed border-warning-soft-border px-3 py-3 flex items-center gap-2 text-start text-muted-foreground cursor-pointer hover-elevate active-elevate-2"
        onClick={model.openMobileBrowse}
        data-testid="mobile-add-item-card"
      >
        <Plus className="h-4 w-4" />
        <span className="text-sm">{t("factory-sales.tapToAddItem")}</span>
      </button>

      {/* Mobile summary */}
      <div className="rounded-xl border border-warning-soft-border bg-warning-soft px-3 py-2 flex items-center justify-between gap-2 mt-2">
        <span className="text-xs text-muted-foreground">
          {tNode("factory-sales.itemsQty", {
            count: validRows.length,
            totalQty,
            value: totalWeight > 0 && ` ${t("factory-sales.kg9", { totalWeight: String(formatNum(totalWeight)) })}`,
          })}
        </span>
        <div className="text-end">
          {totalExpenseAmount > 0 ? (
            <>
              <div className="text-xs text-muted-foreground line-through font-mono">
                {ccPrefix}
                {formatNum(total)}
              </div>
              <div className="text-base font-semibold font-mono" data-testid="text-grand-total-mobile">
                {ccPrefix}
                {formatNum(netTotal)}
              </div>
            </>
          ) : (
            <span className="text-base font-semibold font-mono" data-testid="text-grand-total-mobile">
              {ccPrefix}
              {formatNum(total)}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

function FactoryPosMobileRowCard({
  model,
  row,
  idx,
}: {
  model: FactoryPosModel;
  row: FactoryPosModel["rows"][number];
  idx: number;
}) {
  const { t, tNode } = useModuleTranslation(factorySalesCatalog);
  return (
    <div
      className="rounded-xl border border-border/70 bg-card px-3 py-2.5 shadow-sm flex items-center gap-2 hover-elevate active-elevate-2 cursor-pointer"
      {...activationProps(() => model.openMobileRowEdit(idx), { role: null })}
      data-testid={`mobile-row-card-${idx}`}
    >
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5">
          <span className="text-xs text-muted-foreground shrink-0">{idx + 1}.</span>
          <span className="text-sm font-medium truncate">{row.productName}</span>
        </div>
        {row.refSacReference && (
          <p className="text-xs text-muted-foreground">
            {tNode("factory-sales.kg10", { refSacReference: row.refSacReference, weightPerBale: row.weightPerBale })}
          </p>
        )}
        <div className="text-xs text-muted-foreground mt-0.5 flex items-center gap-2">
          {tNode("factory-sales.qtyPrice", {
            quantity: row.quantity,
            ccPrefix: model.ccPrefix,
            unitPrice: formatNum(row.unitPrice),
          })}
        </div>
      </div>
      <div className="shrink-0 flex items-center gap-1.5">
        <span className="text-sm font-semibold font-mono">
          {model.ccPrefix}
          {formatNum(row.quantity * row.unitPrice)}
        </span>
        <Button
          aria-label={t("factory-sales.delete")}
          variant="ghost"
          size="icon"
          onClick={(e) => {
            e.stopPropagation();
            model.deleteRow(idx);
          }}
          data-testid={`mobile-delete-row-${idx}`}
        >
          <Trash2 className="h-3.5 w-3.5 text-destructive" />
        </Button>
      </div>
    </div>
  );
}
