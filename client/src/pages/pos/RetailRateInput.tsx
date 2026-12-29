import { useState } from "react";
import { Input } from "@/components/ui/input";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";
import { money, type CartLine } from "./retailPosTypes";

export type ChangeRate = (line: CartLine, rate: number, resumeScan: boolean) => void;

export function RetailRateInput({ line, rate, onChange }: { line: CartLine; rate: number; onChange: ChangeRate }) {
  const { t } = useModuleTranslation(posCatalog);
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft?.trim().replace(",", ".") ?? "";
  const next = Number(text);
  const valid = /^(?:\d+\.?\d{0,2}|\.\d{1,2})$/.test(text) && Number.isFinite(next) && next > 0;
  function commit(resumeScan: boolean) {
    setDraft(null);
    if (valid && next !== Number(rate.toFixed(2))) onChange(line, next, resumeScan);
  }
  return (
    <Input
      inputMode="decimal"
      autoComplete="off"
      className="h-9 min-w-0 w-full px-1 text-end font-mono text-sm"
      aria-label={t("pos.editRateFor", { name: line.name })}
      data-testid={`retail-grid-rate-${line.variantId}`}
      value={draft ?? money(rate)}
      aria-invalid={draft !== null && !valid}
      onFocus={(event) => event.currentTarget.select()}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => commit(false)}
      onKeyDown={(event) => {
        if (event.key !== "Enter" && event.key !== "Escape") return;
        event.preventDefault();
        event.stopPropagation();
        if (event.key === "Escape") {
          setDraft(null);
          return;
        }
        if (valid) commit(true);
      }}
    />
  );
}

export function updateCartRate(cart: CartLine[], variantId: number, rate: number): CartLine[] {
  return cart.map((entry) => {
    if (entry.variantId !== variantId) return entry;
    const base = entry.promotion?.promotionPrice ?? entry.price;
    return {
      ...entry,
      priceOverride: rate === base ? null : rate,
      discountType: "none",
      discountValue: 0,
      discountReason: null,
    };
  });
}
