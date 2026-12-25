// Extracted from ./ConfirmCards.tsx
import { Package, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { chatCatalog } from "@/i18n/catalog/chat";

export function StockConfirmationHeading({
  onDismiss,
  isSubmitting,
}: {
  onDismiss: () => void;
  isSubmitting: boolean;
}) {
  const { t } = useModuleTranslation(chatCatalog);
  return (
    <div className="px-3 py-2 bg-success-soft flex items-center justify-between gap-2">
      <div className="flex items-center gap-2">
        <Package className="h-4 w-4 text-success-soft-foreground shrink-0" />
        <span className="text-sm font-semibold text-success-soft-foreground">{t("chat.createStockItem")}</span>
      </div>
      <Button
        aria-label={t("chat.dismiss")}
        variant="ghost"
        size="icon"
        className="h-5 w-5"
        onClick={onDismiss}
        disabled={isSubmitting}
      >
        <X className="h-3 w-3" />
      </Button>
    </div>
  );
}
