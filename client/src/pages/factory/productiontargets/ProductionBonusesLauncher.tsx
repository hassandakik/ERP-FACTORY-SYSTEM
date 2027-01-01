import { Coins } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

/** The daily Production Targets banner that opens the Production Bonuses workspace. */
export function ProductionBonusesLauncher({ onOpen }: { onOpen: () => void }) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return (
    <Card
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl p-4"
      data-testid="production-bonuses-launcher"
    >
      <div className="flex items-center gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand-soft-foreground">
          <Coins className="h-6 w-6" />
        </div>
        <div>
          <p className="font-semibold">{t("factory-production.productionBonuses")}</p>
          <p className="text-xs text-muted-foreground">{t("factory-production.setRatesReviewCalculations")}</p>
        </div>
      </div>
      <Button
        type="button"
        className="max-sm:min-h-11 max-sm:w-full"
        onClick={onOpen}
        data-testid="button-open-production-bonuses"
      >
        {t("factory-production.openProductionBonuses")}
      </Button>
    </Card>
  );
}
