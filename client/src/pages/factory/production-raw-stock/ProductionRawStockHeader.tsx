// Extracted from ./ProductionRawStock.tsx
import { FlaskConical, ArrowDown, Tag, Layers, Calculator } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { translateFixedProductionPlanner } from "@/i18n/fixedProductionPlannerTranslations";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { ExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog } from "@/i18n/catalog/factory-raw";

export function ProductionRawStockHeader({
  setFixedPlannerOpen,
  language,
  recordChanges,
  setCreateMixBatchOpen,
  setOffloadDialogOpen,
  setCategoriesDialogOpen,
}: {
  setFixedPlannerOpen: Dispatch<SetStateAction<boolean>>;
  language: "en" | "ar" | "fr";
  recordChanges: ExistingRecordChangeAccess;
  setCreateMixBatchOpen: Dispatch<SetStateAction<boolean>>;
  setOffloadDialogOpen: Dispatch<SetStateAction<boolean>>;
  setCategoriesDialogOpen: Dispatch<SetStateAction<boolean>>;
}) {
  const { t } = useModuleTranslation(factoryRawCatalog);
  return (
    <PageHeader
      title={t("factory-raw.rawProduction")}
      subtitle={t("factory-raw.rawStockInventoryAnd")}
      icon={<FlaskConical className="h-5 w-5" />}
    >
      <div className="grid w-full grid-cols-1 gap-2 min-[360px]:grid-cols-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center sm:justify-end">
        <Button
          variant="outline"
          onClick={() => setFixedPlannerOpen(true)}
          className="h-11 gap-2 rounded-xl border-blue-300/60 bg-card/80 px-3 text-xs font-semibold shadow-sm transition-colors hover:border-blue-500/50 hover:bg-blue-500/5 dark:border-blue-400/25 sm:h-10"
          data-testid="button-fixed-production-planner"
        >
          <Calculator className="h-4 w-4" /> {translateFixedProductionPlanner("title", language)}
        </Button>
        {!recordChanges.isCreateOnly && (
          <Button
            onClick={() => setCreateMixBatchOpen(true)}
            className="h-11 gap-2 rounded-xl bg-blue-600 px-3 text-xs font-bold text-white shadow-sm shadow-blue-500/20 transition-all hover:-translate-y-0.5 hover:bg-blue-700 hover:shadow-md dark:bg-blue-500 dark:text-white dark:hover:bg-blue-400 sm:h-10"
            data-testid="button-create-mix-batch"
          >
            <Layers className="h-4 w-4" /> <span className="hidden sm:inline">{t("factory-raw.addMixBatch")}</span>
            <span className="sm:hidden">{t("factory-raw.addBatch")}</span>
          </Button>
        )}
        {recordChanges.allowed && (
          <Button
            onClick={() => setOffloadDialogOpen(true)}
            className="h-11 gap-2 rounded-xl bg-emerald-600 px-3 text-xs font-bold text-white shadow-sm shadow-emerald-500/20 transition-all hover:-translate-y-0.5 hover:bg-emerald-700 hover:shadow-md dark:bg-emerald-500 dark:text-emerald-950 dark:hover:bg-emerald-400 sm:h-10"
            data-testid="button-offload-container"
          >
            <ArrowDown className="h-4 w-4" /> {t("factory-raw.offloadContainer")}
          </Button>
        )}
        {recordChanges.allowed && (
          <Button
            variant="outline"
            onClick={() => setCategoriesDialogOpen(true)}
            className="h-11 gap-2 rounded-xl border-warning-soft-border bg-warning-soft px-3 text-xs font-bold text-warning-soft-foreground shadow-sm transition-all hover:-translate-y-0.5 hover:border-warning-soft-border hover:bg-warning-soft hover:shadow-md min-[360px]:col-span-2 sm:h-10 sm:w-auto"
            data-testid="button-manage-categories"
          >
            <Tag className="h-4 w-4" /> {t("factory-raw.categories")}
          </Button>
        )}
      </div>
    </PageHeader>
  );
}
