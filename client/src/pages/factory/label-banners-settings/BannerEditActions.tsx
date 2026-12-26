// Extracted from ./LabelBannerColorCard.tsx
import { Button } from "@/components/ui/button";
import { Loader2, X, Check } from "lucide-react";
import type { useLabelBannersSettingsState } from "./useLabelBannersSettingsState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";

export type BannerState = ReturnType<typeof useLabelBannersSettingsState>;
export type BannerColor = BannerState["colors"][number];

export function BannerEditActions({
  c,
  state,
}: {
  c: BannerColor;
  state: Pick<BannerState, "editMutation" | "editLabel" | "editColorHex" | "setEditingSlug">;
}) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  const { editMutation, editLabel, editColorHex, setEditingSlug } = state;
  return (
    <>
      <Button
        aria-label={t("factory-stock.save")}
        size="icon"
        variant="ghost"
        className="h-7 w-7"
        onClick={() => editMutation.mutate({ slug: c.slug, label: editLabel, colorHex: editColorHex })}
        disabled={editMutation.isPending}
        data-testid={`button-save-edit-${c.slug}`}
      >
        {editMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
      </Button>
      <Button
        aria-label={t("factory-stock.cancel")}
        size="icon"
        variant="ghost"
        className="h-7 w-7"
        onClick={() => setEditingSlug(null)}
        data-testid={`button-cancel-edit-${c.slug}`}
      >
        <X className="h-3.5 w-3.5" />
      </Button>
    </>
  );
}
