import { Button } from "@/components/ui/button";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { suppliersCatalog } from "@/i18n/catalog/suppliers";

/**
 * Says how many zero-balance suppliers are left out of a list, with a way to
 * show them. Where the list has no other control, `shown` turns it into the
 * way to hide them again.
 */
export function ZeroBalanceNotice({
  count,
  shown = false,
  onToggle,
}: {
  count: number;
  shown?: boolean;
  onToggle: () => void;
}) {
  const { t } = useModuleTranslation(suppliersCatalog);
  if (count === 0) return null;
  return (
    <div
      className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground"
      data-testid={shown ? undefined : "notice-hidden-zero-balances"}
    >
      {!shown && <span>{t("suppliers.zeroBalancesHidden", { count })}</span>}
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="text-primary"
        onClick={onToggle}
        data-testid={shown ? "button-hide-zero-balances" : "button-show-zero-balances"}
      >
        {shown ? t("suppliers.hideZero") : t("suppliers.showZero")}
      </Button>
    </div>
  );
}
