import { Button } from "@/components/ui/button";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySetupCatalog } from "@/i18n/catalog/factory-setup";
import type { DoubleStickerColor } from "@shared/doubleStickerSelection";

export type LabelColorOption = { slug: string; label: string; colorHex: string };

type Props = {
  colors: readonly LabelColorOption[];
  selected: readonly DoubleStickerColor[];
  counts: ReadonlyMap<DoubleStickerColor, number>;
  canEdit: boolean;
  onChange: (colors: DoubleStickerColor[]) => void;
};

export function DoubleStickerColorSelection({ colors, selected, counts, canEdit, onChange }: Props) {
  const { t } = useModuleTranslation(factorySetupCatalog);
  const options = [...colors, { slug: null, label: t("factory-setup.doubleStickerNoColor"), colorHex: null }];
  return (
    <section className="space-y-2 rounded-md border p-3">
      <div className="font-medium text-sm">{t("factory-setup.doubleStickerByColor")}</div>
      <p className="text-xs text-muted-foreground">{t("factory-setup.doubleStickerColorHelp")}</p>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={!canEdit}
          onClick={() => onChange(options.map((option) => option.slug))}
        >
          {t("factory-setup.doubleStickerAllColors")}
        </Button>
        <Button type="button" size="sm" variant="outline" disabled={!canEdit} onClick={() => onChange([])}>
          {t("factory-setup.doubleStickerClearColors")}
        </Button>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {options.map(({ slug, label, colorHex }) => (
          <label
            key={slug === null ? "unassigned" : `color:${slug}`}
            className="flex items-center gap-2 rounded border p-2 text-sm"
          >
            <input
              type="checkbox"
              checked={selected.includes(slug)}
              disabled={!canEdit}
              onChange={(event) =>
                onChange(event.target.checked ? [...selected, slug] : selected.filter((color) => color !== slug))
              }
            />
            {colorHex && (
              <span aria-hidden className="h-4 w-4 shrink-0 rounded border" style={{ backgroundColor: colorHex }} />
            )}
            <span className="flex-1">{label}</span>{" "}
            <span className="text-muted-foreground">{counts.get(slug) ?? 0}</span>
          </label>
        ))}
      </div>
    </section>
  );
}
