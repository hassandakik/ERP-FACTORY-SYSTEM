import type { DesignColorOption } from "@/hooks/useLabelDesignColors";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { baleproductsCatalog, baleproductsText } from "@/i18n/catalog/baleproducts";

const defaultNames: Record<string, string> = {
  get white() {
    return baleproductsText("baleproducts.cream");
  },
  get purple() {
    return baleproductsText("baleproducts.purple");
  },
  get green() {
    return baleproductsText("baleproducts.green");
  },
  get gold() {
    return baleproductsText("baleproducts.gold");
  },
};

export function AutomaticBaleLabelDesign({
  slug,
  colors,
  testId,
}: {
  slug: string;
  colors: DesignColorOption[];
  testId?: string;
}) {
  const { t, tNode } = useModuleTranslation(baleproductsCatalog);
  const design = colors.find((option) => option.value === slug);
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-md border px-1.5 py-0.5 text-xs"
      title={t("baleproducts.a4BannerSet")}
      data-testid={testId}
    >
      <span
        aria-hidden="true"
        className="h-3 w-3 rounded-full border border-foreground/30"
        style={{ backgroundColor: design?.color }}
      />
      {tNode("baleproducts.auto", { label: design?.label ?? defaultNames[slug] ?? slug })}
    </span>
  );
}
