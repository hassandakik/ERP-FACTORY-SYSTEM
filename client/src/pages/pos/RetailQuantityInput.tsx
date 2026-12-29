import { useState } from "react";
import { Input } from "@/components/ui/input";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";
import type { CartLine } from "./retailPosTypes";

export type ChangeQuantity = (variantId: number, quantity: number, resumeScan: boolean) => void;

export function RetailQuantityInput({ line, onChange }: { line: CartLine; onChange: ChangeQuantity }) {
  const { t } = useModuleTranslation(posCatalog);
  const [draft, setDraft] = useState<string | null>(null);
  const next = Number(draft);
  const valid = /^\d+$/.test(draft ?? "") && Number.isSafeInteger(next) && next > 0 && next <= line.quantity;
  const invalid = draft !== null && !valid;
  const hint = t("pos.available", { remaining: line.quantity });
  function commit(resumeScan: boolean) {
    setDraft(null);
    if (valid && next !== line.cartQuantity) onChange(line.variantId, next, resumeScan);
  }
  return (
    <div className="min-w-0 flex-1">
      <Input
        inputMode="numeric"
        autoComplete="off"
        className="h-9 w-full px-1 text-center font-mono text-sm aria-invalid:border-destructive"
        aria-label={t("pos.newTransferItemsTable.quantityFor", { stockItemName: line.name })}
        title={hint}
        data-testid={`retail-grid-quantity-${line.variantId}`}
        value={draft ?? String(line.cartQuantity)}
        aria-invalid={invalid}
        onFocus={(event) => event.currentTarget.select()}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => commit(false)}
        onKeyDown={(event) => {
          if (event.key !== "Enter" && event.key !== "Escape") return;
          event.preventDefault();
          event.stopPropagation();
          if (event.key === "Escape") setDraft(null);
          else if (valid) commit(true);
        }}
      />
      {invalid && (
        <div role="alert" className="text-center text-xs text-destructive">
          {line.quantity >= 1 ? `1–${Math.floor(line.quantity)}` : hint}
        </div>
      )}
    </div>
  );
}

export function cartQuantityActions(setCart: React.Dispatch<React.SetStateAction<CartLine[]>>, focusScan: () => void) {
  const onQuantityChange: ChangeQuantity = (variantId, quantity, resumeScan) => {
    setCart((current) =>
      current.map((line) =>
        line.variantId === variantId && quantity <= line.quantity ? { ...line, cartQuantity: quantity } : line
      )
    );
    if (resumeScan) focusScan();
  };
  function onDecrease(variantId: number) {
    setCart((current) =>
      current.map((line) =>
        line.variantId === variantId ? { ...line, cartQuantity: Math.max(1, line.cartQuantity - 1) } : line
      )
    );
  }
  return { onQuantityChange, onDecrease };
}
