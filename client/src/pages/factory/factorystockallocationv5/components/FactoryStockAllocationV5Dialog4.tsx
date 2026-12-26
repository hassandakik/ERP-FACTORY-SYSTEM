import { interfaceLocale } from "@/lib/format/formatSettings";
import { Loader2, AlertTriangle, CheckCircle2, Link2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { STATUS_LABELS } from "../utils";
import type { useFactoryStockAllocationV5Model } from "../useFactoryStockAllocationV5Model";
import { activationProps } from "@/lib/keyboardActivation";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

type Model = ReturnType<typeof useFactoryStockAllocationV5Model>;
export function FactoryStockAllocationV5Dialog4({ model }: { model: Model }) {
  const { t, tNode } = useModuleTranslation(factorySalesCatalog);
  const { linkDialog, setLinkDialog, linkSelected, setLinkSelected, unlinkedQuery, linkMut } = model;
  return (
    <Dialog
      open={!!linkDialog}
      onOpenChange={(open) => {
        if (!open) {
          setLinkDialog(null);
          setLinkSelected(new Set());
        }
      }}
    >
      <DialogContent className="max-w-lg">
        <LinkExistingContainerDialogHeader />

        {linkDialog && (
          <div className="flex flex-col gap-4 py-1">
            <p className="text-sm text-muted-foreground">
              {tNode("factory-sales.linkingTo", {
                proformaName: <span className="font-semibold text-foreground">{linkDialog.proformaName}</span>,
              })}
            </p>

            <div className="flex items-start gap-2 bg-warning-soft border border-warning-soft-border rounded-md px-3 py-2">
              <AlertTriangle className="h-4 w-4 text-warning-soft-foreground shrink-0 mt-0.5" />
              <p className="text-xs text-warning-soft-foreground">{t("factory-sales.onlyLinkContainersThat")}</p>
            </div>

            {unlinkedQuery.isLoading ? (
              <div className="flex items-center justify-center py-6">
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
              </div>
            ) : unlinkedQuery.isError ? (
              <p className="text-sm text-destructive">{t("factory-sales.failedToLoadUnlinked")}</p>
            ) : (unlinkedQuery.data?.orders ?? []).length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-4 italic">
                {t("factory-sales.noUnlinkedLoadingContainers")}
              </p>
            ) : (
              <div className="rounded-md border overflow-hidden max-h-72 overflow-y-auto">
                <div className="grid grid-cols-[20px_1fr_80px_64px_56px] bg-muted px-3 py-2 gap-2 text-xs font-medium text-muted-foreground border-b sticky top-0">
                  <span />
                  <span>{t("factory-sales.containerCustomer")}</span>
                  <span className="text-end">{t("factory-sales.loaded")}</span>
                  <span className="text-end">{t("factory-sales.date")}</span>
                  <span />
                </div>
                {(unlinkedQuery.data?.orders ?? []).map((order) => {
                  const isSelected = linkSelected.has(order.id);
                  const customerMismatch =
                    linkDialog.proformaCustomerId != null &&
                    order.customerId != null &&
                    order.customerId !== linkDialog.proformaCustomerId;
                  return (
                    <div
                      key={order.id}
                      className={cn(
                        "grid grid-cols-[20px_1fr_80px_64px_56px] px-3 py-2 gap-2 items-center text-xs border-b last:border-0",
                        customerMismatch ? "opacity-50 cursor-not-allowed" : "cursor-pointer hover-elevate",
                        isSelected && "bg-primary/5"
                      )}
                      {...activationProps(() => {
                        if (customerMismatch) return;
                        setLinkSelected((prev) => {
                          const next = new Set(prev);
                          if (next.has(order.id)) next.delete(order.id);
                          else next.add(order.id);
                          return next;
                        });
                      })}
                      data-testid={`row-unlinked-order-${order.id}`}
                    >
                      <div
                        className={cn(
                          "w-4 h-4 rounded-sm border flex items-center justify-center shrink-0",
                          isSelected ? "bg-primary border-primary" : "border-muted-foreground/30",
                          customerMismatch && "border-muted-foreground/15"
                        )}
                      >
                        {isSelected && <CheckCircle2 className="h-3 w-3 text-primary-foreground" />}
                      </div>
                      <div className="min-w-0">
                        <div className="font-medium truncate">{order.containerNumber}</div>
                        <div className="text-muted-foreground truncate">{order.customerName}</div>
                        {customerMismatch && (
                          <div className="text-destructive text-[11px]">
                            {t("factory-sales.customerMismatchCannotLink")}
                          </div>
                        )}
                      </div>
                      <div className="text-end font-mono tabular-nums">
                        <span className="text-blue-600 dark:text-blue-400">{order.loadedBaleCount}</span>
                        <span className="text-muted-foreground ms-0.5">{t("factory-sales.bales3")}</span>
                      </div>
                      <div className="text-end text-muted-foreground tabular-nums">
                        {new Date(order.createdAt).toLocaleDateString(interfaceLocale(), {
                          month: "short",
                          day: "numeric",
                        })}
                      </div>
                      <div>
                        <Badge variant="outline" className="text-[11px] h-4 px-1">
                          {STATUS_LABELS[order.status] ?? order.status}
                        </Badge>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        <DialogFooter className="gap-2">
          <Button
            variant="outline"
            onClick={() => {
              setLinkDialog(null);
              setLinkSelected(new Set());
            }}
            data-testid="button-v5-link-cancel"
          >
            {t("factory-sales.cancel")}
          </Button>
          <Button
            onClick={() =>
              linkDialog && linkMut.mutate({ proformaId: linkDialog.proformaId, orderIds: Array.from(linkSelected) })
            }
            disabled={linkMut.isPending || linkSelected.size === 0}
            data-testid="button-v5-link-submit"
          >
            {linkMut.isPending ? (
              <>
                <Loader2 className="h-4 w-4 me-2 animate-spin" />
                {t("factory-sales.linking")}
              </>
            ) : (
              t("factory-sales.linkContainersCount", { count: linkSelected.size })
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function LinkExistingContainerDialogHeader() {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <DialogHeader>
      <DialogTitle className="flex items-center gap-2">
        <Link2 className="h-4 w-4 text-muted-foreground" />
        {t("factory-sales.linkExistingContainer")}
      </DialogTitle>
    </DialogHeader>
  );
}
