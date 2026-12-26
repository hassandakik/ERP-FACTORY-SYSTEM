// Extracted from ./FactoryStatusBuilder.tsx to keep that module under the source-size cap.
import { TabsList } from "@/components/ui/tabs";
import { useCallback, useEffect, useState } from "react";
import { Plus, X } from "lucide-react";
import { cellNeighbourhood, handleStatusCellKey } from "./statusBuilderCellKeys";
import { RenamePageButton, TabLabel } from "../factorystatusbuilder/components/TabLabel";
import { StatusColumnsMenu } from "../factorystatusbuilder/components/StatusColumnsMenu";
import { useFactoryStatusBuilderData } from "./useFactoryStatusBuilderData";
import { useFactoryStatusBuilderSheetEditing } from "./useFactoryStatusBuilderSheetEditing";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

export function useFactoryStatusBuilderState() {
  const data = useFactoryStatusBuilderData();
  // Internal plumbing stays here; everything else is returned to the page as is.
  const {
    autosaveTimerRef,
    createMutation,
    hiddenColumnsBySheet,
    recordChanges,
    setInitialised,
    setSavedAt,
    toast,
    updateSheet,
    ...shared
  } = data;
  const { activeIdx, canCreateSheet, canEdit, localSheets, setActiveIdx, setLocalSheets, setPendingDelete } = data;
  const { silentSaveRef } = data;
  const { focusCell, ...editing } = useFactoryStatusBuilderSheetEditing({
    autosaveTimerRef,
    canCreateSheet,
    canEdit,
    createMutation,
    localSheets,
    recordChanges,
    setActiveIdx,
    setInitialised,
    setLocalSheets,
    setPendingDelete,
    setSavedAt,
    silentSaveRef,
    toast,
    updateSheet,
  });
  const { handleCellKeyDown } = useFactoryStatusBuilderCellNavigation({
    activeIdx,
    addColumn: editing.addColumn,
    canEdit,
    focusCell,
    hiddenColumnsBySheet,
    localSheets,
    updateSheet,
  });
  return { ...shared, ...editing, handleCellKeyDown };
}

function useFactoryStatusBuilderCellNavigation({
  activeIdx,
  addColumn,
  canEdit,
  focusCell,
  hiddenColumnsBySheet,
  localSheets,
  updateSheet,
}: Pick<
  Awaited<ReturnType<typeof useFactoryStatusBuilderData>> &
    Awaited<ReturnType<typeof useFactoryStatusBuilderSheetEditing>>,
  "activeIdx" | "addColumn" | "canEdit" | "focusCell" | "hiddenColumnsBySheet" | "localSheets" | "updateSheet"
>) {
  const handleCellKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>, ri: number, ci: number) => {
      const sheet = localSheets[activeIdx];
      if (!sheet) return;
      const hiddenIds = hiddenColumnsBySheet[sheet.stableId] ?? [];
      handleStatusCellKey(e, { ri, ci, canEdit, focusCell, updateSheet, ...cellNeighbourhood(sheet, hiddenIds, ci) });
    },
    [localSheets, activeIdx, focusCell, updateSheet, hiddenColumnsBySheet, canEdit]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (canEdit && (e.ctrlKey || e.metaKey) && e.key === "i") {
        e.preventDefault();
        addColumn();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeIdx, addColumn, localSheets, canEdit]);
  return { handleCellKeyDown };
}

/** Deletes the active page. It sits beside the tabs: a tab list may hold only tabs. */
function DeletePageButton({ name, onDelete }: { name: string; onDelete: () => void }) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return (
    <button
      type="button"
      aria-label={t("factory-production.deletePage", { name: String(name) })}
      data-testid={`sb-tab-delete-${name}`}
      onClick={onDelete}
      className="inline-flex min-h-11 shrink-0 items-center rounded-full px-2 text-muted-foreground transition-colors hover:text-destructive focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring sm:min-h-9"
    >
      <X className="h-3.5 w-3.5" />
    </button>
  );
}

export function FactoryStatusBuilderSection({
  activeIdx,
  activeSheet,
  addTab,
  canCreateSheet,
  canEdit,
  deleteTab,
  hiddenColIds,
  localSheets,
  renameTab,
  setActiveIdx,
  setColumnHidden,
  setHiddenColumnsBySheet,
  viewMode,
}: Pick<
  ReturnType<typeof useFactoryStatusBuilderState>,
  | "activeIdx"
  | "activeSheet"
  | "addTab"
  | "canCreateSheet"
  | "canEdit"
  | "deleteTab"
  | "hiddenColIds"
  | "localSheets"
  | "renameTab"
  | "setActiveIdx"
  | "setColumnHidden"
  | "setHiddenColumnsBySheet"
  | "viewMode"
>) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const [renameRequest, setRenameRequest] = useState(0);
  return (
    <div className="flex items-center gap-3 border-b border-border/60 px-4 py-2">
      <div className="erp-mobile-scroll-tabs min-w-0 flex-1">
        <div className="flex w-max items-center gap-1">
          <TabsList className="w-max" sticky={false} aria-label={t("factory-production.statusSheetPages")}>
            {localSheets.map((s, idx) => (
              <TabLabel
                key={s.id ?? `new-${idx}`}
                name={s.name}
                active={idx === activeIdx}
                onActivate={() => setActiveIdx(idx)}
                onRename={(v) => renameTab(idx, v)}
                canRename={canEdit}
                renameRequest={renameRequest}
              />
            ))}
          </TabsList>
          {activeSheet && canEdit && (
            <RenamePageButton name={activeSheet.name} onRename={() => setRenameRequest((n) => n + 1)} />
          )}
          {activeSheet && canEdit && localSheets.length > 1 && (
            <DeletePageButton name={activeSheet.name} onDelete={() => deleteTab(activeIdx)} />
          )}
          {canCreateSheet && <AddPageButton addTab={addTab} />}
        </div>
      </div>
      {activeSheet && viewMode === "sheet" && (
        <StatusColumnsMenu
          columns={activeSheet.columns}
          hiddenColumnIds={hiddenColIds}
          onSetHidden={(columnId, hidden) => setColumnHidden(activeSheet.stableId, columnId, hidden)}
          onShowAll={() => setHiddenColumnsBySheet((prev) => ({ ...prev, [activeSheet.stableId]: [] }))}
        />
      )}
    </div>
  );
}

function AddPageButton({ addTab }: { addTab: () => false | void }) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return (
    <button
      type="button"
      data-testid="sb-button-add-tab"
      onClick={addTab}
      className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-full px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring sm:min-h-9"
    >
      <Plus className="h-3.5 w-3.5" />
      {t("factory-production.addPage")}
    </button>
  );
}
