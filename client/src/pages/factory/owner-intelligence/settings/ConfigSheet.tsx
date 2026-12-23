import type { ComponentType } from "react";
import { intelligenceFeature, type IntelligenceFeatureKey } from "@shared/factoryIntelligence/features";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";
import { ExpenseSection, LaborSection, PricingSection, RawCostSection } from "./costSections";
import type { SectionProps } from "./fields";
import { ScheduleSection } from "./ScheduleSection";
import {
  AgingSection,
  DeadStockSection,
  OwnerSection,
  PlanningSection,
  ReconciliationSection,
  TargetSection,
} from "./stockSections";

const SECTIONS: Record<IntelligenceFeatureKey, ComponentType<SectionProps>[]> = {
  "owner-dashboard": [OwnerSection, TargetSection],
  "live-profit": [PricingSection, RawCostSection, ExpenseSection, LaborSection],
  "break-even": [ScheduleSection, ExpenseSection],
  "expected-actual": [TargetSection, ScheduleSection],
  "price-simulator": [PricingSection],
  "labor-cost": [LaborSection],
  "stock-aging": [AgingSection],
  "dead-stock": [DeadStockSection],
  "production-planning": [PlanningSection],
  "balance-control": [ReconciliationSection],
};

type Props = SectionProps & { feature: IntelligenceFeatureKey | null; onClose: () => void };

/** The assumptions one feature uses. Features that share an assumption show the same value. */
export function ConfigSheet({ feature, onClose, ...section }: Props) {
  const { t } = useModuleTranslation(factoryCatalog);
  return (
    <Sheet open={feature !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="sm:max-w-2xl" data-testid="intelligence-config">
        <SheetHeader>
          <SheetTitle>{feature ? intelligenceFeature(feature).label : ""}</SheetTitle>
          <SheetDescription>
            {t("factory.ownerIntelligence.assumptionsForAnalysisOnlyChangesApplyAfter")}
          </SheetDescription>
        </SheetHeader>
        <div className="space-y-6">
          {feature && SECTIONS[feature].map((Section, index) => <Section key={index} {...section} />)}
        </div>
        <Button type="button" className="self-end" onClick={onClose} data-testid="button-config-done">
          {t("factory.ownerIntelligence.done")}
        </Button>
      </SheetContent>
    </Sheet>
  );
}
