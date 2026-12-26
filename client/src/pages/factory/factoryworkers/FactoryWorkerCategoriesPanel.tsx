import { Plus, Pencil, Layers, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/page-state";

import { TabsContent } from "@/components/ui/tabs";

import type { useFactoryWorkersModel } from "./useFactoryWorkersModel";
import { confirmDestructive } from "@/components/ConfirmHost";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog } from "@/i18n/catalog/factory-staff";

interface FactoryWorkersModelProps {
  model: ReturnType<typeof useFactoryWorkersModel>;
}

export function FactoryWorkerCategoriesPanel({ model }: FactoryWorkersModelProps) {
  const { t, tNode } = useModuleTranslation(factoryStaffCatalog);
  const {
    showCategories,
    workers,
    categories,
    deleteCatMutation,
    openNewCategory,
    openEditCategory,
    canChangeExistingRecords,
    canCreate,
  } = model;

  return (
    <>
      {showCategories && (
        <TabsContent value="categories" className="mt-0">
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/60 bg-primary/5 p-4">
              <p className="text-sm text-muted-foreground">{t("factory-staff.groupWorkersIntoCategories")}</p>
              {canCreate("POST", "/api/factory/worker-categories") && (
                <Button onClick={openNewCategory} className="rounded-lg shadow-sm" data-testid="button-add-category">
                  <Plus className="h-4 w-4 me-2" />
                  {t("factory-staff.newCategory")}
                </Button>
              )}
            </div>

            {categories.length === 0 ? (
              <EmptyState
                icon={Layers}
                title={t("factory-staff.noCategoriesYet")}
                description={t("factory-staff.createACategoryTo")}
                className="rounded-xl bg-muted/20 py-16"
              />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {categories.map((cat) => {
                  const ids = Array.isArray(cat.workerIds) ? (cat.workerIds as number[]) : [];
                  const catWorkers = (workers ?? []).filter((w) => ids.includes(w.id));
                  const activeMembers = catWorkers.filter((w) => w.active);
                  return (
                    <div
                      key={cat.id}
                      className="space-y-3 rounded-xl border border-border/70 bg-card/80 p-5 shadow-sm transition-shadow hover:shadow-md"
                      data-testid={`card-category-${cat.id}`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-semibold text-sm" data-testid={`text-cat-name-${cat.id}`}>
                            {cat.name}
                          </p>
                          <p className="text-xs text-muted-foreground mt-0.5">
                            {tNode("factory-staff.activeWorkers", { count: activeMembers.length })}
                          </p>
                        </div>
                        {canChangeExistingRecords && (
                          <div className="flex gap-1 shrink-0">
                            <Button
                              aria-label={t("factory-staff.edit")}
                              size="icon"
                              variant="ghost"
                              onClick={() => openEditCategory(cat)}
                              data-testid={`button-edit-cat-${cat.id}`}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              aria-label={t("factory-staff.delete")}
                              size="icon"
                              variant="ghost"
                              onClick={voidAsync(async () => {
                                if (await confirmDestructive(t("factory-staff.delete")))
                                  deleteCatMutation.mutate(cat.id);
                              })}
                              disabled={deleteCatMutation.isPending}
                              data-testid={`button-delete-cat-${cat.id}`}
                            >
                              <Trash2 className="h-3.5 w-3.5 text-destructive" />
                            </Button>
                          </div>
                        )}
                      </div>
                      {activeMembers.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {activeMembers.slice(0, 6).map((w) => (
                            <Badge
                              key={w.id}
                              variant="secondary"
                              className="text-xs font-normal no-default-active-elevate"
                            >
                              {w.fullName}
                            </Badge>
                          ))}
                          {activeMembers.length > 6 && (
                            <Badge variant="outline" className="text-xs font-normal no-default-active-elevate">
                              {tNode("factory-staff.more", { value: activeMembers.length - 6 })}
                            </Badge>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </TabsContent>
      )}
    </>
  );
}
