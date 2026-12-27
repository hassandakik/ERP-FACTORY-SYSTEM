import { Plus, AlertCircle, Trash2, ArrowLeft, Container } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ErrorState, LoadingState } from "@/components/ui/page-state";
import { PageHeader } from "@/components/PageHeader";
import { OtwSummaryView } from "./OtwSummaryView";
import { ContainerListView } from "./ContainerListView";
import { ContainerFormDialog } from "./ContainerFormDialog";
import { ContainerDetailDialog } from "./ContainerDetailDialog";
import { PostOffloadDialog } from "./PostOffloadDialog";
import { BulkDeleteDialog, SingleDeleteDialog, ReverseOffloadDialog } from "./ContainerDialogs";
import { useFactoryContainersState } from "./useFactoryContainersState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryContainersCatalog } from "@/i18n/catalog/factory-containers";

function ViewModeButton({
  viewMode,
  showList,
  showSummary,
}: {
  viewMode: "list" | "summary";
  showList: () => void;
  showSummary: () => void;
}) {
  const { t } = useModuleTranslation(factoryContainersCatalog);
  return viewMode === "summary" ? (
    <Button variant="outline" onClick={showList} data-testid="button-view-list" className="gap-2">
      <AlertCircle className="h-4 w-4" /> {t("factory-containers.allContainers")}
    </Button>
  ) : (
    <Button variant="outline" onClick={showSummary} data-testid="button-view-summary" className="gap-2">
      <ArrowLeft className="h-4 w-4 rtl:-scale-x-100" /> {t("factory-containers.factoryContainers")}
    </Button>
  );
}

export default function FactoryContainers() {
  const { t, tNode } = useModuleTranslation(factoryContainersCatalog);
  const {
    bulkDeleteOpen,
    containers,
    editingContainer,
    expandedSuppliers,
    filteredContainers,
    listColumnControls,
    otwColumnControls,
    fmtOtwKg,
    hasActiveFilters,
    error,
    isError,
    isFetching,
    isPending,
    refetch,
    ledgerAccounts,
    navigate,
    openEdit,
    openOtwGroups,
    otwContainers,
    otwGrandTotals,
    otwSupplierGroups,
    pendingDeleteId,
    postOffloadContainer,
    recordChanges,
    resetFilters,
    reversingContainer,
    searchQuery,
    selectedIds,
    setBulkDeleteOpen,
    setEditingContainer,
    setExpandedSuppliers,
    setFilter,
    setPendingDeleteId,
    setPostOffloadContainer,
    setReversingContainer,
    setSelectedIds,
    setViewContainer,
    setViewMode,
    statusFilter,
    suppliers,
    toggleOtwGroup,
    viewContainer,
    viewMode,
  } = useFactoryContainersState();

  const showContainers = !isPending && (!isError || (containers?.length ?? 0) > 0);

  return (
    <div className="space-y-5 pb-5 sm:space-y-6" data-testid="factory-containers-screen">
      <section className="relative overflow-hidden rounded-2xl border border-border/70 bg-background p-4 shadow-sm dark:bg-slate-950 sm:p-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -end-20 -top-24 size-72 rounded-full bg-blue-500/10 blur-3xl dark:bg-indigo-500/15"
        />
        <div className="relative">
          <PageHeader
            title={t("factory-containers.factoryContainers")}
            subtitle={t("factory-containers.trackIncomingContainersSeparat")}
            backTarget="/factory/production-report"
            icon={
              <span className="flex size-11 items-center justify-center rounded-xl border border-violet-400/25 bg-blue-500/20 text-violet-600 shadow-sm dark:text-violet-300">
                <Container className="h-6 w-6" />
              </span>
            }
          >
            <div className="flex flex-wrap items-center gap-2">
              {selectedIds.size > 0 && recordChanges.allowed && (
                <Button
                  variant="destructive"
                  onClick={() => setBulkDeleteOpen(true)}
                  data-testid="button-delete-selected"
                >
                  <Trash2 className="me-2 h-4 w-4" />
                  {tNode("factory-containers.deleteSelected", { size: selectedIds.size })}
                </Button>
              )}
              <ViewModeButton
                viewMode={viewMode}
                showList={() => setViewMode("list")}
                showSummary={() => {
                  setSelectedIds(new Set());
                  setViewMode("summary");
                }}
              />
              {!recordChanges.isCreateOnly && <AddContainerButton navigate={navigate} />}
            </div>
          </PageHeader>
        </div>
      </section>

      {isPending && <LoadingState title={t("factory-containers.loadingFactoryContainers")} />}
      {isError && (
        <ErrorState
          title={t("factory-containers.couldNotLoadFactory")}
          description={showContainers ? t("factory-containers.showingTheLastLoaded") : error?.message}
          actionLabel={t("factory-containers.retry")}
          onAction={() => void refetch()}
          actionPending={isFetching}
        />
      )}

      {showContainers && viewMode === "summary" && (
        <OtwSummaryView
          otwContainers={otwContainers}
          otwSupplierGroups={otwSupplierGroups}
          otwGrandTotals={otwGrandTotals}
          openOtwGroups={openOtwGroups}
          toggleOtwGroup={toggleOtwGroup}
          fmtOtwKg={fmtOtwKg}
          onViewContainer={setViewContainer}
          columnControls={otwColumnControls}
        />
      )}

      {showContainers && viewMode === "list" && (
        <ContainerListView
          containers={containers}
          filteredContainers={filteredContainers}
          suppliers={suppliers}
          searchQuery={searchQuery}
          setSearchQuery={(next) => setFilter("searchQuery", next)}
          statusFilter={statusFilter}
          setStatusFilter={(next) => setFilter("statusFilter", next)}
          hasActiveFilters={hasActiveFilters}
          onResetFilters={resetFilters}
          expandedSuppliers={expandedSuppliers}
          setExpandedSuppliers={setExpandedSuppliers}
          selectedIds={selectedIds}
          setSelectedIds={setSelectedIds}
          onView={setViewContainer}
          onEdit={openEdit}
          onDelete={setPendingDeleteId}
          onPostOffload={setPostOffloadContainer}
          onReverseOffload={setReversingContainer}
          columnControls={listColumnControls}
        />
      )}

      {/* ── Dialogs ───────────────────────────────────────────────────────── */}
      <ContainerFormDialog
        open={!!editingContainer}
        editingContainer={editingContainer}
        suppliers={suppliers}
        ledgerAccounts={ledgerAccounts}
        onClose={() => setEditingContainer(null)}
      />

      <ContainerDetailDialog
        container={viewContainer}
        suppliers={suppliers}
        ledgerAccounts={ledgerAccounts}
        onClose={() => setViewContainer(null)}
        onEdit={(c) => {
          setViewContainer(null);
          openEdit(c);
        }}
      />

      <PostOffloadDialog
        container={postOffloadContainer}
        ledgerAccounts={ledgerAccounts}
        onClose={() => setPostOffloadContainer(null)}
      />

      <BulkDeleteDialog
        open={bulkDeleteOpen}
        selectedIds={selectedIds}
        onClose={() => setBulkDeleteOpen(false)}
        onDeleted={() => setSelectedIds(new Set())}
      />

      <SingleDeleteDialog containerId={pendingDeleteId} onClose={() => setPendingDeleteId(null)} />

      <ReverseOffloadDialog container={reversingContainer} onClose={() => setReversingContainer(null)} />
    </div>
  );
}

function AddContainerButton({ navigate }: { navigate: ReturnType<typeof useFactoryContainersState>["navigate"] }) {
  const { t } = useModuleTranslation(factoryContainersCatalog);
  return (
    <Button
      onClick={() => navigate("/factory/containers/new")}
      data-testid="button-add-factory-container"
      className="gap-2"
    >
      <Plus className="h-4 w-4" /> {t("factory-containers.addContainer")}
    </Button>
  );
}
