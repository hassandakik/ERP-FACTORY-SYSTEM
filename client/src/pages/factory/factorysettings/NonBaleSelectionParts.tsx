import { Button } from "@/components/ui/button";
import { NumericInput } from "@/components/ui/numeric-input";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySetupCatalog } from "@/i18n/catalog/factory-setup";
import { stickerCopiesForProduct, type doubleStickerSelection } from "@shared/doubleStickerSelection";
import type { LabelColorOption } from "./DoubleStickerColorSelection";

export type SelectionProduct = {
  id: number;
  code: string;
  articleCode: string | null;
  name: string;
  weightKg: string | null;
  labelDesignColor?: string | null;
};
export type SelectionMode = "priority" | "doubleSticker";

export function SelectionModeButtons({
  isDouble,
  disabled,
  setMode,
}: {
  isDouble: boolean;
  disabled: boolean;
  setMode: (mode: SelectionMode) => void;
}) {
  const { t } = useModuleTranslation(factorySetupCatalog);
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        type="button"
        variant={isDouble ? "outline" : "default"}
        aria-pressed={!isDouble}
        disabled={disabled}
        onClick={() => setMode("priority")}
      >
        {t("factory-setup.nonBalePriorityItems")}
      </Button>
      <Button
        type="button"
        variant={isDouble ? "default" : "outline"}
        aria-pressed={isDouble}
        disabled={disabled}
        onClick={() => setMode("doubleSticker")}
      >
        {t("factory-setup.doubleStickerPrinting")}
      </Button>
    </div>
  );
}

export function SelectionBulkActions({
  isDouble,
  canEdit,
  selected,
  products,
  filtered,
  onChange,
}: {
  isDouble: boolean;
  canEdit: boolean;
  selected: number[];
  filtered: SelectionProduct[];
  onChange: (ids: number[]) => void;
  products: SelectionProduct[];
}) {
  const { t, tNode } = useModuleTranslation(factorySetupCatalog);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={!canEdit}
        onClick={() => onChange(products.map((i) => i.id))}
      >
        {t("factory-setup.selectAll")}
      </Button>
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={!canEdit}
        onClick={() => onChange([...selected, ...filtered.map((i) => i.id)])}
      >
        {tNode("factory-setup.selectAllFiltered", { count: filtered.length })}
      </Button>
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={!canEdit}
        onClick={() => onChange(selected.filter((id) => !filtered.some((i) => i.id === id)))}
      >
        {t("factory-setup.deselectFiltered")}
      </Button>
      {isDouble && (
        <Button type="button" size="sm" variant="outline" disabled={!canEdit} onClick={() => onChange([])}>
          {t("factory-setup.deselectAllDoubleSticker")}
        </Button>
      )}
      <span className="text-sm text-muted-foreground">
        {tNode("factory-setup.selected", { count: selected.length })}
      </span>
    </div>
  );
}

export function SelectionItemsList({
  isDouble,
  canEdit,
  selected,
  filtered,
  rules,
  labelColors,
  onChange,
}: {
  isDouble: boolean;
  canEdit: boolean;
  selected: number[];
  filtered: SelectionProduct[];
  onChange: (ids: number[]) => void;
  rules: ReturnType<typeof doubleStickerSelection>;
  labelColors: LabelColorOption[] | undefined;
}) {
  const { t } = useModuleTranslation(factorySetupCatalog);
  return (
    <div className="border rounded-md max-h-[45vh] overflow-y-auto divide-y max-sm:max-h-none max-sm:overflow-visible">
      {filtered.map((item) => (
        <label key={item.id} className="flex items-center gap-3 p-2 cursor-pointer">
          <input
            type="checkbox"
            disabled={!canEdit}
            checked={selected.includes(item.id)}
            onChange={(e) =>
              onChange(e.target.checked ? [...selected, item.id] : selected.filter((id) => id !== item.id))
            }
          />
          <span className="flex-1 text-sm">
            {item.name} <span className="text-muted-foreground">({item.articleCode || item.code})</span>
            {isDouble && item.labelDesignColor && (
              <span className="ms-2 text-xs text-muted-foreground">
                {labelColors?.find((color) => color.slug === item.labelDesignColor)?.label ?? item.labelDesignColor}
              </span>
            )}
            {isDouble && stickerCopiesForProduct(rules, item) === 2 && (
              <span className="ms-2 text-xs text-muted-foreground">{t("factory-setup.doubleStickerTwoCopies")}</span>
            )}
          </span>
          <span className="text-sm">{item.weightKg ?? "—"} KG</span>
        </label>
      ))}
    </div>
  );
}

export function MinWeightField({ minKg, setMinKg }: { minKg: string; setMinKg: (value: string) => void }) {
  const { t } = useModuleTranslation(factorySetupCatalog);
  return (
    <NumericInput
      min="0"
      aria-label={t("factory-setup.minimumKg")}
      placeholder={t("factory-setup.minimumKg")}
      value={minKg}
      onChange={(e) => setMinKg(e.target.value)}
    />
  );
}

export function MaxWeightField({ maxKg, setMaxKg }: { maxKg: string; setMaxKg: (value: string) => void }) {
  const { t } = useModuleTranslation(factorySetupCatalog);
  return (
    <NumericInput
      min="0"
      aria-label={t("factory-setup.maximumKg")}
      placeholder={t("factory-setup.maximumKg")}
      value={maxKg}
      onChange={(e) => setMaxKg(e.target.value)}
    />
  );
}
