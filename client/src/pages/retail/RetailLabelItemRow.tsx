// One variant row of RetailLabelPrintDialog.
import type { Dispatch, SetStateAction } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { NumericInput } from "@/components/ui/numeric-input";
import type { RetailLabelRequestItem } from "./retailLabelsParts";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";

export function RetailLabelItemRow({
  item,
  receiptMode,
  disabled,
  remaining,
  batchCopies,
  selected,
  setSelected,
  copies,
  setCopies,
}: {
  item: RetailLabelRequestItem;
  receiptMode: boolean;
  /** Busy or printing. */
  disabled: boolean;
  remaining: number;
  /** Labels of this variant in the next receipt batch. */
  batchCopies: number;
  selected: boolean;
  setSelected: Dispatch<SetStateAction<Set<number>>>;
  copies: number;
  setCopies: Dispatch<SetStateAction<Record<number, number>>>;
}) {
  const { t, tNode } = useModuleTranslation(retailCatalog);
  return (
    <div className="flex min-w-0 items-center gap-2 rounded-md border p-2 sm:gap-3">
      {receiptMode && (
        <Checkbox
          aria-label={t("retail.retailLabels.include", { title: String(item.title) })}
          checked={selected}
          disabled={remaining === 0 || disabled}
          onCheckedChange={(checked) =>
            setSelected((current) => {
              const next = new Set(current);
              if (checked === true) next.add(item.variantId);
              else next.delete(item.variantId);
              return next;
            })
          }
        />
      )}
      <div className="min-w-0 flex-1">
        <div className="whitespace-normal text-sm font-medium [overflow-wrap:anywhere]" data-no-translate>
          {item.title}
        </div>
        <div className="break-all font-mono text-xs text-muted-foreground">{item.barcode}</div>
        {receiptMode && (
          <div className="text-xs text-muted-foreground">
            {tNode("retail.retailLabels.receivedUnprepared", {
              receivedQuantity: item.receivedQuantity ?? 0,
            })}{" "}
            {remaining}
          </div>
        )}
      </div>
      {receiptMode ? (
        <div className="w-20 shrink-0 text-end text-sm tabular-nums">
          {batchCopies}
          <span className="block text-xs text-muted-foreground">{t("retail.retailLabels.thisBatch")}</span>
        </div>
      ) : (
        <NumericInput
          min={0}
          max={1000000}
          disabled={disabled}
          className="w-20 min-w-0 shrink-0"
          aria-label={t("retail.retailLabels.copies")}
          value={copies}
          onChange={(event) =>
            setCopies((current) => ({
              ...current,
              [item.variantId]: Math.min(1000000, Math.max(0, Math.round(Number(event.target.value) || 0))),
            }))
          }
        />
      )}
    </div>
  );
}
