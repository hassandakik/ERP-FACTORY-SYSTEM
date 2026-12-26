import type { Proforma } from "@/pages/factory/pendingloadings/FactoryPendingLoadingsTypes";
// Extracted from ./FactoryPendingLoadings.tsx to keep that module under the source-size cap.
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ChevronDown, ChevronRight, Package, Users, Weight, X } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatKg } from "@/lib/formatNumber";
import { DirectoryChunks } from "@/components/DirectoryChunks";
import { useFactoryPendingLoadingsState } from "./useFactoryPendingLoadingsState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog, factoryLoadingText } from "@/i18n/catalog/factory-loading";

export function FactoryPendingLoadingsListPendingLoadings({
  collapsedCustomers,
  groups,
  renderLoadCard,
  toggleCustomer,
}: Pick<
  ReturnType<typeof useFactoryPendingLoadingsState>,
  "collapsedCustomers" | "groups" | "renderLoadCard" | "toggleCustomer"
>) {
  const { t, tNode } = useModuleTranslation(factoryLoadingCatalog);
  const groupList = Array.from(groups.values());
  // A group counts as the cards it shows (a collapsed one only its header), so the
  // page mounts the cards near the screen and never splits one customer's group.
  const cardsShown = (index: number) => {
    const group = groupList[index];
    if (group.loads.length === 1) return 1;
    return collapsedCustomers.has(group.customerId) ? 1 : group.loads.length + 1;
  };
  return (
    <div className="space-y-3" data-testid="list-pending-loadings">
      <DirectoryChunks
        count={groupList.length}
        itemWeight={cardsShown}
        chunkClassName="space-y-3"
        render={(start, end) => groupList.slice(start, end).map(renderGroup)}
      />
    </div>
  );

  function renderGroup(group: (typeof groupList)[number]) {
    if (group.loads.length === 1) return renderLoadCard(group.loads[0]);
    const isExpanded = !collapsedCustomers.has(group.customerId);
    const groupBales = group.loads.reduce((sum, load) => sum + (load.totalQtyBales || 0), 0);
    const groupKg = group.loads.reduce((sum, load) => sum + (Number.parseFloat(load.totalWeightKg || "0") || 0), 0);
    return (
      <div
        key={"group-" + group.customerId}
        className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm"
      >
        <button
          type="button"
          onClick={() => toggleCustomer(group.customerId)}
          aria-expanded={isExpanded}
          aria-label={
            isExpanded
              ? factoryLoadingText("factory-loading.collapseLoadings", { customer: group.customerName })
              : factoryLoadingText("factory-loading.expandLoadings", { customer: group.customerName })
          }
          className="flex w-full flex-wrap items-center justify-between gap-2 bg-primary/5 px-4 py-3 text-start transition-colors hover:bg-primary/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
          data-testid={"card-group-" + group.customerId}
        >
          <span className="flex min-w-0 flex-wrap items-center gap-2.5">
            {isExpanded ? (
              <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
            ) : (
              <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground rtl:-scale-x-100" />
            )}
            <Users className="h-4 w-4 shrink-0 text-primary" />
            <span className="font-bold tracking-tight" data-testid={"text-group-customer-" + group.customerId}>
              {group.customerName}
            </span>
            <Badge variant="secondary" className="rounded-lg border border-border/70">
              {tNode("factory-loading.loadings", { count: group.loads.length })}
            </Badge>
          </span>
          <span className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground sm:text-sm">
            <span className="inline-flex items-center gap-1">
              <Package className="h-3.5 w-3.5" />{" "}
              {tNode("factory-loading.balesTotal", { groupBales: groupBales.toLocaleString() })}
            </span>
            <span className="inline-flex items-center gap-1">
              <Weight className="h-3.5 w-3.5" /> {formatKg(groupKg)}
            </span>
            <span className="hidden text-xs lg:inline">
              {isExpanded ? t("factory-loading.clickToCollapse") : t("factory-loading.clickToExpand")}
            </span>
          </span>
        </button>
        {isExpanded && (
          <div className="space-y-2 border-t border-border/70 p-2.5 sm:p-3">
            {group.loads.map((load) => renderLoadCard(load, true))}
          </div>
        )}
      </div>
    );
  }
}

export function FactoryPendingLoadingsDialogSection({
  closeLinkDialog,
  formatDisplayDate,
  handleConfirmLink,
  linkProformaMutation,
  linkTarget,
  proformas,
  proformasLoading,
  selectedProformaId,
  setSelectedProformaId,
}: Pick<
  ReturnType<typeof useFactoryPendingLoadingsState>,
  | "closeLinkDialog"
  | "formatDisplayDate"
  | "handleConfirmLink"
  | "linkProformaMutation"
  | "linkTarget"
  | "proformas"
  | "proformasLoading"
  | "selectedProformaId"
  | "setSelectedProformaId"
>) {
  const { t, tNode } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <Dialog
      open={!!linkTarget}
      onOpenChange={(open) => {
        if (!open) closeLinkDialog();
      }}
    >
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{tNode("factory-loading.linkProformaToLoading", { id: linkTarget?.id })}</DialogTitle>
          <DialogDescription>
            {tNode("factory-loading.selectAProformaFor", { customerName: <strong>{linkTarget?.customerName}</strong> })}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2 max-h-[400px] overflow-y-auto py-2">
          {proformasLoading ? (
            <div className="space-y-2">
              {[1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-14 w-full" />
              ))}
            </div>
          ) : proformas.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6">{t("factory-loading.noProformasFoundFor")}</p>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setSelectedProformaId(null)}
                className={`w-full text-start rounded-md border p-3 transition-colors ${
                  selectedProformaId === null ? "border-primary bg-primary/5" : "border-border hover-elevate"
                }`}
                data-testid="option-no-proforma"
              >
                <div className="flex items-center gap-2">
                  <X className="h-4 w-4 text-muted-foreground" />
                  <span className="text-sm font-medium text-muted-foreground">
                    {t("factory-loading.noProformaUnlink")}
                  </span>
                </div>
              </button>

              {proformas.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelectedProformaId(p.id)}
                  className={`w-full text-start rounded-md border p-3 transition-colors ${
                    selectedProformaId === p.id ? "border-primary bg-primary/5" : "border-border hover-elevate"
                  }`}
                  data-testid={`option-proforma-${p.id}`}
                >
                  <ProformaSection p={p} />
                  {p.createdAt && (
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {tNode("factory-loading.created2", { split: formatDisplayDate(p.createdAt.split("T")[0]) })}
                    </p>
                  )}
                </button>
              ))}
            </>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={closeLinkDialog} data-testid="button-cancel-link">
            {t("factory-loading.cancel")}
          </Button>
          <Button
            onClick={handleConfirmLink}
            disabled={linkProformaMutation.isPending}
            data-testid="button-confirm-link"
          >
            {linkProformaMutation.isPending ? t("factory-loading.linking") : t("factory-loading.confirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ProformaSection({ p }: { p: Proforma }) {
  const { t, tNode } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <div className="flex items-center justify-between gap-2 flex-wrap">
      <div className="flex items-center gap-2">
        <span className="font-medium text-sm">{p.name || t("factory-loading.proforma2", { id: String(p.id) })}</span>
        <Badge variant={p.status === "ACTIVE" ? "default" : "secondary"} className="text-xs no-default-active-elevate">
          {p.status}
        </Badge>
      </div>
      <span className="text-xs text-muted-foreground">
        {tNode("factory-loading.lines", { count: p.lines?.length ?? 0 })}
      </span>
    </div>
  );
}
