import { useRef, useState, type KeyboardEvent } from "react";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { RetailProduct, RetailVariant } from "./retailInventoryTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";

function moveFocus(input: HTMLInputElement, direction: number, fallback = false) {
  const scope = input.closest("[data-retail-price-editor-scope]");
  if (!scope) return;
  const fields = Array.from(scope.querySelectorAll<HTMLInputElement>("input[data-retail-price-input]:not(:disabled)"));
  const index = fields.indexOf(input);
  if (index < 0) return;
  const next = fields[index + direction] ?? (fallback ? fields[index - direction] : undefined);
  if (next) {
    next.focus();
    next.select();
  }
}

function PriceInput({ product, variant }: { product: RetailProduct; variant: RetailVariant }) {
  const { t } = useModuleTranslation(retailCatalog);

  const { toast } = useToast();
  const [draft, setDraft] = useState<{ value: string; expected: number } | null>(null);
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false);
  const current = draft?.value ?? String(variant.sellingPrice);
  const label = [product.brand.name, product.category, variant.color, variant.size, variant.barcode]
    .filter(Boolean)
    .join(" · ");

  async function save(input: HTMLInputElement) {
    if (inFlight.current) return;
    const value = current.trim();
    const price = Number(value);
    if (!/^(?:\d+(?:\.\d{0,6})?|\.\d{1,6})$/.test(value) || !Number.isFinite(price) || price >= 1e14) {
      toast({ title: t("retail.retailInlineSellingPrices.enterAValidNonNegativeSelling"), variant: "destructive" });
      return;
    }
    if (!draft || price === draft.expected) {
      setDraft(null);
      moveFocus(input, 1);
      return;
    }
    inFlight.current = true;
    setSaving(true);
    try {
      await apiRequest("PATCH", `/api/retail/products/${product.id}`, {
        updateSellingPrice: { variantId: variant.id, sellingPrice: price, expectedSellingPrice: draft.expected },
      });
      // Advance before reloading: the saved row may disappear under the price filter.
      if (document.activeElement === input) moveFocus(input, 1, true);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["retail-products"] }),
        queryClient.invalidateQueries({ queryKey: ["retail-product"] }),
        queryClient.invalidateQueries({ queryKey: ["retail-catalog-navigation"] }),
        queryClient.invalidateQueries({ queryKey: ["retail-catalog-facets"] }),
        queryClient.invalidateQueries({ queryKey: ["retail-pos-items"] }),
      ]);
      setDraft(null);
      toast({ title: t("retail.retailInlineSellingPrices.sellingPriceSaved") });
    } catch (error) {
      toast({
        title: t("retail.retailInlineSellingPrices.couldNotSaveSellingPrice"),
        description: (error as Error).message,
        variant: "destructive",
      });
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      moveFocus(event.currentTarget, event.key === "ArrowDown" ? 1 : -1);
    } else if (event.key === "Enter") {
      event.preventDefault();
      void save(event.currentTarget);
    } else if (event.key === "Escape" && !inFlight.current) {
      event.preventDefault();
      setDraft(null);
    }
  }

  return (
    <div className="flex items-center gap-1">
      <span aria-hidden="true">$</span>
      <Input
        type="text"
        inputMode="decimal"
        value={current}
        aria-label={t("retail.retailInlineSellingPrices.sellingPriceFor", { label: String(label) })}
        data-retail-price-input
        aria-busy={saving}
        readOnly={saving}
        className="h-9 w-24 min-w-0 tabular-nums"
        onFocus={(event) => event.currentTarget.select()}
        onChange={(event) => setDraft({ value: event.target.value, expected: draft?.expected ?? variant.sellingPrice })}
        onKeyDown={onKeyDown}
      />
    </div>
  );
}

export function RetailInlineSellingPrices({
  product,
  variants,
  companyKey,
}: {
  product: RetailProduct;
  variants: RetailVariant[];
  companyKey: number;
}) {
  if (!variants.length) return <span>—</span>;
  return (
    <div className="space-y-1">
      {variants.map((variant) => (
        <div key={`${companyKey}:${variant.id}`} className="flex flex-wrap items-center gap-1">
          {variants.length > 1 && (
            <span className="text-xs text-muted-foreground">
              {variant.color} · {variant.size}
            </span>
          )}
          <PriceInput product={product} variant={variant} />
        </div>
      ))}
    </div>
  );
}
