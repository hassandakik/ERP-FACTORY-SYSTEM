// Extracted from ./ProductionRawStock.tsx
import { ArrowDown, Tag, Layers, Calculator } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { QUIET_HEADER_CLASS } from "@/components/pageLook";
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
    <div className={QUIET_HEADER_CLASS}>
      <PageHeader title={t("factory-raw.rawProduction")} subtitle={t("factory-raw.rawStockInventoryAnd")}>
        <div className="grid w-full grid-cols-1 gap-2 min-[360px]:grid-cols-2 sm:flex sm:w-auto sm:max-w-full sm:flex-wrap sm:items-center sm:justify-end">
          <Button
            variant="outline"
            onClick={() => setFixedPlannerOpen(true)}
            className="gap-2"
            data-testid="button-fixed-production-planner"
          >
            <Calculator className="h-4 w-4" /> {translateFixedProductionPlanner("title", language)}
          </Button>
          {!recordChanges.isCreateOnly && (
            <Button onClick={() => setCreateMixBatchOpen(true)} className="gap-2" data-testid="button-create-mix-batch">
              <Layers className="h-4 w-4" /> <span className="hidden sm:inline">{t("factory-raw.addMixBatch")}</span>
              <span className="sm:hidden">{t("factory-raw.addBatch")}</span>
            </Button>
          )}
          {recordChanges.allowed && (
            <Button
              variant="outline"
              onClick={() => setOffloadDialogOpen(true)}
              className="gap-2"
              data-testid="button-offload-container"
            >
              <ArrowDown className="h-4 w-4" /> {t("factory-raw.offloadContainer")}
            </Button>
          )}
          {recordChanges.allowed && (
            <Button
              variant="outline"
              onClick={() => setCategoriesDialogOpen(true)}
              className="gap-2 min-[360px]:col-span-2 sm:w-auto"
              data-testid="button-manage-categories"
            >
              <Tag className="h-4 w-4" /> {t("factory-raw.categories")}
            </Button>
          )}
        </div>
      </PageHeader>
    </div>
  );
}
