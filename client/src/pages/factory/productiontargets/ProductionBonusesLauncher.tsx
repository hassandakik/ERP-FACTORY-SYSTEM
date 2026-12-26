import { Coins } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

/** The daily Production Targets banner that opens the Production Bonuses workspace. */
export function ProductionBonusesLauncher({ onOpen }: { onOpen: () => void }) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return (
    <div className="pt-bonus-banner" data-testid="production-bonuses-launcher">
      <div className="flex items-center gap-3">
        <div className="pt-bonus-icon">
          <Coins className="h-6 w-6" />
        </div>
        <div>
          <p className="font-semibold">{t("factory-production.productionBonuses")}</p>
          <p className="text-xs text-muted-foreground">{t("factory-production.setRatesReviewCalculations")}</p>
        </div>
      </div>
      <Button type="button" className="pt-btn-violet" onClick={onOpen} data-testid="button-open-production-bonuses">
        {t("factory-production.openProductionBonuses")}
      </Button>
    </div>
  );
}
