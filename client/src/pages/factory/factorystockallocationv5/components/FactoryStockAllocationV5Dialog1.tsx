import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { labelled } from "../../shared/factoryA11yProps";
import type { useFactoryStockAllocationV5Model } from "../useFactoryStockAllocationV5Model";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

type Model = ReturnType<typeof useFactoryStockAllocationV5Model>;
export function FactoryStockAllocationV5Dialog1({ model }: { model: Model }) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const {
    addCtDialog,
    setAddCtDialog,
    ctCount,
    ctNames,
    handleCtCountChange,
    handleCtNameChange,
    addContainersMut,
    submitAddContainers,
  } = model;
  return (
    <Dialog
      open={!!addCtDialog}
      onOpenChange={(open) => {
        if (!open) setAddCtDialog(null);
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t("factory-sales.addContainers")}</DialogTitle>
        </DialogHeader>

        {addCtDialog && (
          <div className="flex flex-col gap-4 py-1">
            <AddingToExistingContainersNote addCtDialog={addCtDialog} />

            {/* Number of containers */}
            <div className="flex items-center gap-3">
              <label className="text-sm font-medium w-36 shrink-0">{t("factory-sales.numberToAdd")}</label>
              <NumericInput
                min={1}
                max={50}
                value={ctCount}
                onChange={(e) => handleCtCountChange(parseInt(e.target.value) || 1)}
                className="w-24"
                {...labelled(t("factory-sales.numberToAdd"), "input-v5-ct-count")}
              />
            </div>

            {/* Editable name list */}
            <div className="flex flex-col gap-2 max-h-60 overflow-y-auto pe-1">
              {ctNames.map((name, idx) => {
                const isDupe = ctNames.filter((n) => n.trim() === name.trim() && name.trim()).length > 1;
                return (
                  <div key={idx} className="flex items-center gap-2">
                    <span className="text-xs text-muted-foreground w-6 text-end shrink-0">{idx + 1}.</span>
                    <Input
                      value={name}
                      onChange={(e) => handleCtNameChange(idx, e.target.value)}
                      placeholder={t("factory-sales.container", { value: String(addCtDialog.existingCount + idx + 1) })}
                      className={cn("flex-1", isDupe && "border-destructive focus-visible:ring-destructive")}
                      data-testid={`input-v5-ct-name-${idx}`}
                    />
                    {isDupe && (
                      <span className="text-[11px] text-destructive shrink-0">{t("factory-sales.duplicate")}</span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => setAddCtDialog(null)} data-testid="button-v5-ct-cancel">
            {t("factory-sales.cancel")}
          </Button>
          <Button onClick={submitAddContainers} disabled={addContainersMut.isPending} data-testid="button-v5-ct-submit">
            {addContainersMut.isPending ? (
              <>
                <Loader2 className="h-4 w-4 me-2 animate-spin" />
                {t("factory-sales.adding2")}
              </>
            ) : (
              t("factory-sales.addContainersCount", { count: ctCount })
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function AddingToExistingContainersNote({
  addCtDialog,
}: {
  addCtDialog: { proformaId: number; proformaName: string; existingCount: number };
}) {
  const { tNode } = useModuleTranslation(factorySalesCatalog);
  return (
    <p className="text-sm text-muted-foreground">
      {tNode("factory-sales.addingToExistingContainers", {
        count: Number(addCtDialog.existingCount),
        proformaName: <span className="font-semibold text-foreground">{addCtDialog.proformaName}</span>,
        existingCount: addCtDialog.existingCount,
      })}
    </p>
  );
}
