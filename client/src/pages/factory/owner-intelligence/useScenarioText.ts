import type { SimulatorText } from "./scenarioReports";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";

export function useScenarioText() {
  const { t } = useModuleTranslation(factoryCatalog);
  const text: Record<SimulatorText, string> = {
    current: t("factory.ownerIntelligence.current"),
    simulated: t("factory.ownerIntelligence.simulated"),
    difference: t("factory.ownerIntelligence.difference"),
    value: t("factory.ownerIntelligence.sellingValue"),
    cost: t("factory.ownerIntelligence.productionCost"),
    profit: t("factory.ownerIntelligence.estimatedProfit"),
    margin: t("factory.ownerIntelligence.marginPercent"),
    profitKg: t("factory.ownerIntelligence.profitPerKg"),
    breakEvenKg: t("factory.ownerIntelligence.breakEvenKg"),
    scenario: t("factory.ownerIntelligence.scenario"),
    scenarios: t("factory.ownerIntelligence.breakEvenScenarios"),
    results: t("factory.ownerIntelligence.currentAndSimulated"),
    items: t("factory.ownerIntelligence.items"),
    item: t("factory.ownerIntelligence.item"),
    category: t("factory.ownerIntelligence.category"),
    grade: t("factory.ownerIntelligence.grade"),
    destination: t("factory.ownerIntelligence.destination"),
    bales: t("factory.ownerIntelligence.bales"),
    newBales: t("factory.ownerIntelligence.simulatedBales"),
    price: t("factory.ownerIntelligence.currentPrice"),
    newPrice: t("factory.ownerIntelligence.simulatedPrice"),
    newValue: t("factory.ownerIntelligence.simulatedValue"),
    note: t("factory.ownerIntelligence.aWhatIfResultActualPricesCosts"),
    fixed: t("factory.ownerIntelligence.fixedCost"),
    valueKg: t("factory.ownerIntelligence.valuePerKg"),
    variableKg: t("factory.ownerIntelligence.variableCostPerKg"),
    contribution: t("factory.ownerIntelligence.contributionPerKg"),
    breakEvenBales: t("factory.ownerIntelligence.breakEvenBales"),
    achievement: t("factory.ownerIntelligence.achievementPercent"),
  };
  return (key: SimulatorText) => text[key];
}
