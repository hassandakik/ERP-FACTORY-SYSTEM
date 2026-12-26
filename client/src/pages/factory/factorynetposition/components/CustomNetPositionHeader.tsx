// Extracted from ./DetailsCustomNetPositionView.tsx
import { CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Equal, Eye, EyeOff } from "lucide-react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryBooksCatalog } from "@/i18n/catalog/factory-books";

export function CustomNetPositionHeader({
  hiddenShownCount,
  showAll,
  hideAll,
  totalShownCount,
  isPositive,
  formatAmount,
  customNet,
}: {
  hiddenShownCount: number;
  showAll: () => void;
  hideAll: () => void;
  totalShownCount: number;
  isPositive: boolean;
  formatAmount: (n: number) => string;
  customNet: number;
}) {
  const { t } = useModuleTranslation(factoryBooksCatalog);
  return (
    <CardHeader className="pb-3">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <CardTitle className="text-base">{t("factory-books.customNetPositionView")}</CardTitle>
          <p className="text-xs text-muted-foreground mt-0.5">{t("factory-books.hideAccountsToSee")}</p>
        </div>
        <div className="flex items-center flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={hiddenShownCount === 0}
            onClick={showAll}
            data-testid="button-show-all-accounts"
          >
            <Eye className="h-3.5 w-3.5 me-1.5" aria-hidden="true" />
            {t("factory-books.showAll")}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={hiddenShownCount === totalShownCount}
            onClick={hideAll}
            data-testid="button-hide-all-accounts"
          >
            <EyeOff className="h-3.5 w-3.5 me-1.5" aria-hidden="true" />
            {t("factory-books.hideAll")}
          </Button>
          <div
            className={`flex items-center gap-2 px-3 py-1.5 rounded-md text-sm font-bold font-mono ${isPositive ? "bg-success-soft text-success-soft-foreground" : "bg-destructive-soft text-destructive-soft-foreground"}`}
          >
            <Equal className="h-3.5 w-3.5" />
            {formatAmount(customNet)}
          </div>
        </div>
      </div>
    </CardHeader>
  );
}
