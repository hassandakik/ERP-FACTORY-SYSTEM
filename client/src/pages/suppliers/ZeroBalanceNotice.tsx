import { Button } from "@/components/ui/button";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { suppliersCatalog } from "@/i18n/catalog/suppliers";

/** Says how many zero-balance suppliers are left out of a list, with a way to show them. */
export function ZeroBalanceNotice({ count, onShow }: { count: number; onShow: () => void }) {
  const { t } = useModuleTranslation(suppliersCatalog);
  if (count === 0) return null;
  return (
    <div
      className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground"
      data-testid="notice-hidden-zero-balances"
    >
      <span>{t("suppliers.zeroBalancesHidden", { count })}</span>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="text-primary"
        onClick={onShow}
        data-testid="button-show-zero-balances"
      >
        {t("suppliers.showZero")}
      </Button>
    </div>
  );
}
