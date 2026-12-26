import { ArrowLeft, Layers, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs } from "@/components/ui/tabs";

import { FactoryWorkerCategoriesPanel } from "./FactoryWorkerCategoriesPanel";
import { FactoryWorkersDialogs } from "./FactoryWorkersDialogs";
import { FactoryWorkersRosterPanel } from "./FactoryWorkersRosterPanel";
import type { useFactoryWorkersModel } from "./useFactoryWorkersModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog } from "@/i18n/catalog/factory-staff";

interface FactoryWorkersModelProps {
  model: ReturnType<typeof useFactoryWorkersModel>;
}

/**
 * Keep category management as a URL-addressable sub-page rather than a second
 * Workers/Categories pill row. The model and its mutations stay unchanged.
 * The parent hubs clear "mode" whenever a different tab is selected.
 */
export function FactoryWorkersView({ model }: FactoryWorkersModelProps) {
  const { t, tNode } = useModuleTranslation(factoryStaffCatalog);
  const { showWorkersList, showCategories, categories, mode, setMode } = model;

  if (!showWorkersList && !showCategories) {
    return (
      <div className="rounded-xl border p-5 text-sm text-muted-foreground">{t("factory-staff.noWorkersPagesAre")}</div>
    );
  }

  return (
    <div className="space-y-5">
      {mode === "categories" && showCategories ? (
        <section className="space-y-5" data-testid="worker-categories-page">
          <div className="flex flex-wrap items-center gap-3 border-b border-border/60 pb-4">
            {showWorkersList && (
              <Button variant="outline" size="sm" onClick={() => setMode("list")} data-testid="button-back-to-workers">
                <ArrowLeft className="me-2 h-4 w-4 rtl:-scale-x-100" />
                {t("factory-staff.backToWorkers")}
              </Button>
            )}
            <div className="flex items-center gap-3">
              <div className="rounded-xl bg-primary/10 p-2 text-primary">
                <Layers className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-xl font-semibold tracking-tight">{t("factory-staff.workerCategories")}</h2>
                <p className="text-sm text-muted-foreground">
                  {tNode("factory-staff.categoriesManageWorkerGroups", { count: categories.length })}
                </p>
              </div>
            </div>
          </div>
          <Tabs value="categories">
            <FactoryWorkerCategoriesPanel model={model} />
          </Tabs>
        </section>
      ) : showWorkersList ? (
        <section aria-label={t("factory-staff.workersRoster")} data-testid="workers-roster-page">
          <Tabs value="workers">
            <FactoryWorkersRosterPanel model={model} onOpenCategories={() => setMode("categories")} />
          </Tabs>
        </section>
      ) : (
        <div className="flex items-center gap-2 text-muted-foreground">
          <Users className="h-4 w-4" />
          {t("factory-staff.noWorkersListAvailable")}
        </div>
      )}
      <FactoryWorkersDialogs model={model} />
    </div>
  );
}
