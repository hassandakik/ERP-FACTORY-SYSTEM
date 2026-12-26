// Extracted from ./ContainerExtraItemsDialog.tsx
import { SearchField } from "@/components/ui/search-field";
import { Label } from "@/components/ui/label";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryContainersCatalog } from "@/i18n/catalog/factory-containers";

export type Product = {
  id: number;
  articleCode: string | null;
  name: string;
  active?: boolean;
  sellingPrice?: string | null;
};

export type ExtraItem = { articleCode: string; productName: string; expectedQty: number; pricePerBale: string };

export function ContainerExtraItemsArticleSearch({
  search,
  setSearch,
  matchingProducts,
  priceByCode,
  setSelectedCode,
  extras,
  setQuantity,
  setPriceInput,
  selectedCode,
}: {
  search: string;
  setSearch: Dispatch<SetStateAction<string>>;
  matchingProducts: Product[];
  priceByCode: Map<string, string>;
  setSelectedCode: Dispatch<SetStateAction<string>>;
  extras: ExtraItem[];
  setQuantity: Dispatch<SetStateAction<string>>;
  setPriceInput: Dispatch<SetStateAction<string>>;
  selectedCode: string;
}) {
  const { t } = useModuleTranslation(factoryContainersCatalog);
  return (
    <div className="space-y-3">
      <Label htmlFor="extra-article-search">{t("factory-containers.findArticleByCode")}</Label>
      <SearchField
        id="extra-article-search"
        value={search}
        onValueChange={setSearch}
        placeholder={t("factory-containers.searchArticles")}
        data-testid="input-container-extra-search"
      />
      <div className="max-h-44 space-y-1 overflow-y-auto rounded-md border p-1">
        {matchingProducts.map((p) => {
          if (!p.articleCode) return null;
          const code = p.articleCode.trim().toUpperCase();
          const agreed = Number(priceByCode.get(code) ?? 0);
          const selling = Number(p.sellingPrice ?? 0);
          return (
            <button
              type="button"
              key={p.id}
              onClick={() => {
                setSelectedCode(code);
                const existing = extras.find((e) => e.articleCode.trim().toUpperCase() === code);
                setQuantity(String(existing?.expectedQty ?? 1));
                setPriceInput(existing ? String(existing.pricePerBale) : "");
              }}
              className={`flex w-full items-center justify-between gap-3 rounded px-3 py-2 text-start text-xs hover:bg-muted ${selectedCode === code ? "bg-primary/10 ring-1 ring-primary/30" : ""}`}
              data-testid={`select-container-extra-${code}`}
            >
              <span className="min-w-0 truncate">
                <strong className="me-2 font-mono">{code}</strong>
                {p.name}
              </span>
              <span className="shrink-0 tabular-nums">
                {agreed > 0
                  ? t("factory-containers.agreed", { agreed: String(agreed.toFixed(2)) })
                  : selling > 0
                    ? t("factory-containers.selling", { selling: String(selling.toFixed(2)) })
                    : t("factory-containers.unpriced")}
              </span>
            </button>
          );
        })}
        {!matchingProducts.length && (
          <p className="p-3 text-sm text-muted-foreground">{t("factory-containers.noArticlesFound")}</p>
        )}
      </div>
    </div>
  );
}
