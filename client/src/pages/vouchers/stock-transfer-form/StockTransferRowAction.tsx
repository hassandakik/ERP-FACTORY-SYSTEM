import { Button } from "@/components/ui/button";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog } from "@/i18n/catalog/vouchers";

export function StockTransferRowAction({ onAction, testId }: { onAction: () => void; testId: string }) {
  const { t } = useModuleTranslation(vouchersCatalog);
  return (
    <Button
      aria-label={t("vouchers.remove2")}
      type="button"
      variant="ghost"
      size="icon"
      onClick={onAction}
      className="h-8 w-8"
      data-testid={testId}
    >
      ×
    </Button>
  );
}
