import { Input } from "@/components/ui/input";
import { LayoutGrid, Plus, X } from "lucide-react";

import { calcDiff } from "./factorystatusbuilder/utils";
import { LinkDialog } from "./factorystatusbuilder/components/LinkDialog";
import { StatusHistoryPanel } from "./factorystatusbuilder/components/StatusHistoryPanel";
import { DeleteConfirmationDialog } from "./factorystatusbuilder/components/DeleteConfirmationDialog";
import { StatusViewToggle } from "./factorystatusbuilder/components/StatusViewToggle";
import { StatusBuilderToolbar } from "./factorystatusbuilder/components/StatusBuilderToolbar";
import { FactoryStatusBuilderSection, useFactoryStatusBuilderState } from "./useFactoryStatusBuilderState";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import { FactoryStatusBuilderSheetBody } from "./FactoryStatusBuilderSheetBody";

// ── Types ─────────────────────────────────────────────────────────────────────

const columnHeaderInput = (ci: number) => ({
  "aria-label": `Column ${ci + 1}`,
  "data-testid": `sb-input-col-header-${ci}`,
});

/** The last header cell: the add-column button, named for screen readers when it is not offered. */
function AddColumnHead({ canEdit, onAdd }: { canEdit: boolean; onAdd: () => void }) {
  return (
    <th className="border-b border-border/60 bg-slate-100 px-3 py-2 text-center dark:bg-slate-800/90">
      <span className="sr-only">Actions</span>
      {canEdit && (
        <button
          data-testid="sb-button-add-column"
          onClick={onAdd}
          className="text-muted-foreground hover:text-foreground transition-colors"
          title="Add column"
        >
          <Plus className="h-4 w-4" />
        </button>
      )}
    </th>
  );
}

export default function FactoryStatusBuilder() {
  const {
    apiSheets,
    refetch,
    isError,
    activeIdx,
    activeSheet,
    addColumn,
    addRow,
    addTab,
    canCreateSheet,
    canEdit,
    copyLinkValueAsManual,
    deleteMutation,
    deleteTab,
    fileInputRef,
    fmtLabel,
    handleCellKeyDown,
    handleExport,
    handleSaveLink,
    hiddenColIds,
    historyLoading,
    historyLog,
    importMutation,
    isDirty,
    isLoading,
    linkDialog,
    localSheets,
    openLinkDialog,
    pendingDelete,
    removeColumn,
    removeRow,
    renameTab,
    saveMutation,
    savedAt,
    setActiveIdx,
    setCellDirect,
    setColumnHeader,
    setColumnHidden,
    setHiddenColumnsBySheet,
    setLinkDialog,
    setLocalSheets,
    setPendingDelete,
    setRowLabel,
    setViewMode,
    silentSaveRef,
    unlinkCell,
    viewMode,
  } = useFactoryStatusBuilderState();

  // ── Render ─────────────────────────────────────────────────────────────────
  if (isLoading) {
    return <LoadingState title="Loading pages…" />;
  }

  if (isError && !apiSheets) {
    return <ErrorState onAction={() => void refetch()} actionLabel="Try again" />;
  }

  const diffRow = activeSheet ? calcDiff(localSheets, activeSheet) : [];

  return (
    <>
      <div className="flex flex-col flex-1 min-h-0 overflow-hidden rounded-xl border border-border/70 bg-card shadow-sm dark:shadow-black/20">
        {/* Link dialog */}
        <LinkDialog
          state={linkDialog}
          sheets={localSheets}
          onClose={() => setLinkDialog((prev) => ({ ...prev, open: false }))}
          onSave={handleSaveLink}
        />

        {/* Toolbar */}
        <StatusBuilderToolbar
          fileInputRef={fileInputRef}
          onImportFile={(file) => importMutation.mutate(file)}
          importPending={importMutation.isPending}
          onExport={() => void handleExport()}
          exportDisabled={localSheets.length === 0}
          savedAt={savedAt}
          isDirty={isDirty}
          savePending={saveMutation.isPending}
          onSave={() => {
            silentSaveRef.current = false;
            saveMutation.mutate(localSheets);
          }}
          canEdit={canEdit}
        />

        <StatusViewToggle viewMode={viewMode} onChange={setViewMode} />

        <FactoryStatusBuilderSection
          activeIdx={activeIdx}
          activeSheet={activeSheet}
          addTab={addTab}
          canCreateSheet={canCreateSheet}
          canEdit={canEdit}
          deleteTab={deleteTab}
          hiddenColIds={hiddenColIds}
          localSheets={localSheets}
          renameTab={renameTab}
          setActiveIdx={setActiveIdx}
          setColumnHidden={setColumnHidden}
          setHiddenColumnsBySheet={setHiddenColumnsBySheet}
          viewMode={viewMode}
        />

        {/* Content */}
        {!activeSheet ? (
          <EmptyState
            icon={LayoutGrid}
            title="No pages yet. Import an Excel file or add a page."
            className="flex-1 rounded-none border-0"
          />
        ) : viewMode === "history" ? (
          <StatusHistoryPanel historyLoading={historyLoading} historyLog={historyLog} />
        ) : (
          /* ── Spreadsheet grid ── */
          <div className="flex-1 min-h-0 overflow-auto px-4 pb-5 pt-4">
            <div className="w-fit min-w-full overflow-hidden rounded-xl border border-border/70 bg-background shadow-sm">
              <table className="w-full border-separate border-spacing-0 text-sm" data-testid="sb-grid-table">
                <thead className="sticky top-0 z-30">
                  <tr>
                    <th className="min-w-[230px] border-b border-e border-border/60 bg-slate-100 px-4 py-3 text-start text-xs font-semibold uppercase tracking-wide text-muted-foreground dark:bg-slate-800/90">
                      Label
                    </th>
                    {activeSheet.columns.map((col, ci) => (
                      <th
                        key={col.id}
                        className={`min-w-[180px] border-b border-e border-border/60 bg-slate-100 px-2 py-2 text-center font-medium dark:bg-slate-800/90 ${hiddenColIds.includes(col.id) ? "hidden" : ""}`}
                      >
                        <div className="flex items-center gap-1">
                          <Input
                            value={col.label}
                            onChange={(e) => setColumnHeader(ci, e.target.value)}
                            readOnly={!canEdit}
                            className="h-8 border-0 bg-transparent px-1 text-center text-xs font-bold tracking-wide text-foreground shadow-none focus-visible:ring-1 focus-visible:ring-primary"
                            {...columnHeaderInput(ci)}
                          />
                          {canEdit && (
                            <button
                              data-testid={`sb-button-remove-col-${ci}`}
                              onClick={() =>
                                setPendingDelete({ type: "col", idx: ci, label: col.label || `Column ${ci + 1}` })
                              }
                              className="shrink-0 rounded p-1 text-muted-foreground/70 transition-colors hover:bg-destructive/10 hover:text-destructive"
                              title="Delete column (removes data); use Columns to hide instead"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      </th>
                    ))}
                    <AddColumnHead canEdit={canEdit} onAdd={addColumn} />
                  </tr>
                </thead>

                <FactoryStatusBuilderSheetBody
                  activeSheet={activeSheet}
                  fmtLabel={fmtLabel}
                  setRowLabel={setRowLabel}
                  canEdit={canEdit}
                  setPendingDelete={setPendingDelete}
                  localSheets={localSheets}
                  hiddenColIds={hiddenColIds}
                  setCellDirect={setCellDirect}
                  handleCellKeyDown={handleCellKeyDown}
                  setActiveIdx={setActiveIdx}
                  openLinkDialog={openLinkDialog}
                  unlinkCell={unlinkCell}
                  copyLinkValueAsManual={copyLinkValueAsManual}
                  addRow={addRow}
                  diffRow={diffRow}
                />
              </table>
            </div>
          </div>
        )}
      </div>

      <DeleteConfirmationDialog
        pendingDelete={pendingDelete}
        onOpenChange={(isOpen) => {
          if (!isOpen) setPendingDelete(null);
        }}
        onConfirm={(pending) => {
          if (pending.type === "row") removeRow(pending.idx);
          else if (pending.type === "col") removeColumn(pending.idx);
          else {
            const sheet = localSheets[pending.idx];
            if (sheet) {
              if (sheet.id) deleteMutation.mutate(sheet.id);
              else {
                setLocalSheets((prev) => prev.filter((_, i) => i !== pending.idx));
                setActiveIdx((prev) => Math.max(0, prev - 1));
              }
            }
          }
          setPendingDelete(null);
        }}
      />
    </>
  );
}
