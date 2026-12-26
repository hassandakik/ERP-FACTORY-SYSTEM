import { getPriorityScanLetter, getPriorityScanLetterInk } from "@shared/priorityScanColors";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog } from "@/i18n/catalog/factory-loading";

/**
 * An approved priority color always displays its fixed assigned letter.
 * Legacy/unsupported saved colors keep their visible swatch without inventing a letter.
 */
export function PriorityScanColorLetter({ color, size = "md" }: { color: string; size?: "sm" | "md" }) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  const letter = getPriorityScanLetter(color);
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full border border-black/20 font-bold shadow-xs ${size === "sm" ? "h-6 w-6 text-xs" : "h-8 w-8 text-sm"}`}
      style={{ backgroundColor: color, color: letter ? getPriorityScanLetterInk(color) : undefined }}
      role="img"
      aria-label={
        letter
          ? t("factory-loading.priorityColorLetter", { color: String(color.toUpperCase()), letter: String(letter) })
          : t("factory-loading.legacyPriorityColor", { color: String(color) })
      }
      title={letter ? `${letter} · ${color.toUpperCase()}` : color}
    >
      {letter}
    </span>
  );
}
