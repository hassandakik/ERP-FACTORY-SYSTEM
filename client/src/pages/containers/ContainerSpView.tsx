import { Link } from "wouter";
import { PageHeader } from "@/components/PageHeader";
import { ReportExportMenu } from "@/components/export/ReportExportMenu";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EmptyState, LoadingState } from "@/components/ui/page-state";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Plus, Package, Eye, Ban, Loader2, Truck, Check } from "lucide-react";
import { useContainerSpViewState, type ContainerSpViewProps } from "./useContainerSpViewState";
import { ContainerSpViewFilters } from "./ContainerSpViewFilters";
import { activationProps } from "@/lib/keyboardActivation";
import { formatNumber } from "@/lib/format/numbers";

export function ContainerSpView(props: ContainerSpViewProps) {
  const {
    allSpItems,
    canCancel,
    cancelContainer,
    columnRules,
    exportContainers,
    filtered,
    formatAmount,
    formatDisplayDate,
    isSpLoading,
    offloadedContainers,
    otwContainers,
    reason,
    recordChanges,
    searchTerm,
    selectedContainer,
    setLocation,
    setReason,
    setSearchTerm,
    setSelectedContainer,
    setStatusFilter,
    setSupplierFilter,
    statusFilter,
    supplierFilter,
    supplierNames,
    totalValue,
    visibleContainers,
  } = useContainerSpViewState(props);

  return (
    <div className="space-y-4 sm:space-y-6">
      <PageHeader title="Container Tracking" subtitle="Track containers and manage offloading">
        <div className="flex flex-wrap gap-2">
          <ReportExportMenu
            align="start"
            data-testid="button-export-dropdown"
            options={[
              {
                id: "containers",
                label: "Export Excel",
                kind: "excel",
                onSelect: () => exportContainers(false),
                disabled: !props.hasLoadedSources,
                testId: "button-export-excel",
              },
              {
                id: "containers-full",
                label: "Export Excel (Full)",
                kind: "excel",
                onSelect: () => exportContainers(true),
                disabled: !props.hasLoadedSources,
                testId: "button-export-all-full",
              },
            ]}
          />
          {recordChanges.canCreate("POST", "/api/po-import/import") && (
            <Button className="gap-2" onClick={() => setLocation("/po-import")} data-testid="button-add-container">
              <Plus className="h-4 w-4" /> Import PO
            </Button>
          )}
        </div>
      </PageHeader>
      {props.loadError}
      {props.hasLoadedSources && (
        <div className="flex flex-wrap gap-3" data-testid="sp-container-summary">
          <div className="rounded-lg bg-muted/60 px-3 py-2 flex items-center gap-2">
            <Package className="h-4 w-4 text-muted-foreground" />
            <strong className="text-sm">{visibleContainers.length}</strong>
            <span className="text-xs text-muted-foreground">Containers</span>
          </div>
          <div className="rounded-lg bg-blue-500/10 px-3 py-2 flex items-center gap-2">
            <Truck className="h-4 w-4 text-blue-600" />
            <strong className="text-sm">{otwContainers.length}</strong>
            <span className="text-xs text-muted-foreground">OTW</span>
          </div>
          <div className="rounded-lg bg-success-soft px-3 py-2 flex items-center gap-2">
            <Check className="h-4 w-4 text-success-soft-foreground" />
            <strong className="text-sm">{offloadedContainers.length}</strong>
            <span className="text-xs text-muted-foreground">Offloaded</span>
          </div>
          <div className="rounded-lg bg-primary/10 px-3 py-2 flex items-center gap-2">
            <strong className="text-sm tabular-nums">{formatAmount(totalValue)}</strong>
            <span className="text-xs text-muted-foreground">total value</span>
          </div>
        </div>
      )}
      <ContainerSpViewFilters
        searchTerm={searchTerm}
        setSearchTerm={setSearchTerm}
        statusFilter={statusFilter}
        setStatusFilter={setStatusFilter}
        supplierFilter={supplierFilter}
        setSupplierFilter={setSupplierFilter}
        supplierNames={supplierNames}
      />
      {columnRules.controls}

      {isSpLoading ? (
        <LoadingState title="Loading containers…" />
      ) : filtered.length === 0 ? (
        props.hasLoadedSources &&
        !props.loadError && (
          <EmptyState
            icon={Package}
            title={
              allSpItems.length === 0
                ? "No containers yet. Click Import Container to add one."
                : columnRules.noMatches
                  ? "No containers match the column filters."
                  : "No containers match your search."
            }
          />
        )
      ) : (
        <div className="space-y-2">
          {filtered.map((c) => {
            const detailPath = c._source === "erp" ? `/containers/${c.id}?src=erp` : `/containers/${c.id}`;
            const rowIsNavigable = !c.statusCancelled;
            return (
              <div
                key={c._key}
                className={`flex flex-col gap-3 p-4 rounded-xl border border-border bg-card sm:flex-row sm:items-center sm:gap-4 ${
                  rowIsNavigable ? "hover-elevate cursor-pointer" : "opacity-75"
                }`}
                {...activationProps(
                  () => {
                    if (rowIsNavigable) setLocation(detailPath);
                  },
                  { role: null }
                )}
                data-testid={`row-sp-container-${c.id}`}
              >
                <ContainerSpRowIdentity container={c} />
                <div className="text-start sm:text-end">
                  <p className="text-xs text-muted-foreground">{c.dateLabel}</p>
                  <p className="text-sm font-mono">{formatDisplayDate(c.date)}</p>
                </div>
                <div className="text-start sm:text-end">
                  <p className="text-xs text-muted-foreground">Total (USD)</p>
                  <p className="text-sm font-mono font-semibold">
                    ${formatNumber(c.totalUsd, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </p>
                </div>
                {canCancel && c._source === "sp" && c.status === "open" && (
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={(event) => {
                      event.stopPropagation();
                      setSelectedContainer(c);
                      setReason("");
                    }}
                    data-testid={`button-cancel-sp-container-${c.id}`}
                  >
                    <Ban className="h-4 w-4 me-1" />
                    Cancel
                  </Button>
                )}
                {rowIsNavigable && (
                  <Link href={detailPath} onClick={(event) => event.stopPropagation()}>
                    <Button
                      size="sm"
                      variant="outline"
                      data-testid={`button-view-sp-${c.id}`}
                      data-remote-control-safe="true"
                      data-remote-control-action="view-container"
                    >
                      <Eye className="h-4 w-4 me-1" />
                      View PO
                    </Button>
                  </Link>
                )}
              </div>
            );
          })}
        </div>
      )}

      <Dialog
        open={!!selectedContainer}
        onOpenChange={(open) => {
          if (!open && !cancelContainer.isPending) {
            setSelectedContainer(null);
            setReason("");
          }
        }}
      >
        <DialogContent>
          {renderDialogHeader()}
          <div className="space-y-3">
            <div className="rounded-md border bg-muted/30 p-3 text-sm">
              <p className="font-medium">{selectedContainer?.displayName}</p>
              <p className="text-muted-foreground">{selectedContainer?.supplierName}</p>
            </div>
            <label className="text-sm font-medium" htmlFor="sp-container-cancellation-reason">
              Required reason
            </label>
            <textarea
              id="sp-container-cancellation-reason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              rows={4}
              maxLength={500}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              placeholder="Explain why the open container is being cancelled…"
              data-testid="input-sp-container-cancellation-reason"
            />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setSelectedContainer(null)} disabled={cancelContainer.isPending}>
                Keep container
              </Button>
              <Button
                variant="destructive"
                onClick={() => cancelContainer.mutate()}
                disabled={reason.trim().length < 5 || cancelContainer.isPending}
                data-testid="confirm-cancel-sp-container"
              >
                {cancelContainer.isPending && <Loader2 className="me-2 h-4 w-4 animate-spin" />}
                Cancel container
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

interface ContainerSpRowIdentityProps {
  container: {
    displayName: string;
    subName: string | null;
    supplierName: string;
    statusLabel: string;
    statusOffloaded: boolean;
    statusCancelled: boolean;
  };
}

function renderDialogHeader() {
  return (
    <DialogHeader>
      <DialogTitle>Cancel Supplier Partner container</DialogTitle>
      <DialogDescription>
        Only an open container with no offload, stock movement, or used prepaid charge can be cancelled. The Goods OTW
        voucher is reversed and unused prepaid charges are detached rather than deleted.
      </DialogDescription>
    </DialogHeader>
  );
}

function ContainerSpRowIdentity({ container }: ContainerSpRowIdentityProps) {
  return (
    <div className="flex flex-1 min-w-0 items-center gap-3">
      <div className="shrink-0 w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center">
        <Package className="h-5 w-5 text-primary" />
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-semibold text-sm font-mono">{container.displayName}</span>
          <Badge
            variant="outline"
            className={
              container.statusCancelled
                ? "text-muted-foreground border-muted-foreground/40"
                : container.statusOffloaded
                  ? "text-success-soft-foreground border-success-soft-border"
                  : "border-transparent bg-info-soft text-info-soft-foreground"
            }
          >
            {container.statusLabel}
          </Badge>
        </div>
        <p className="text-xs text-muted-foreground mt-0.5">
          {container.supplierName}
          {container.subName ? ` · PO ${container.subName}` : ""}
        </p>
      </div>
    </div>
  );
}
