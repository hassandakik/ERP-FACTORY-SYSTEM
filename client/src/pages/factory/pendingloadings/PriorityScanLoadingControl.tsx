import { ArrowDown, ArrowUp, Palette } from "lucide-react";

import { Button } from "@/components/ui/button";
import { PriorityScanColorLetter } from "../priority-scan/PriorityScanColorLetter";
import { PriorityScanLoadingDialog } from "./PriorityScanLoadingDialog";
import {
  usePriorityScanLoadingControlState,
  type PriorityScanLoadingControlProps,
} from "./usePriorityScanLoadingControlState";

export function PriorityScanLoadingControl({ load }: PriorityScanLoadingControlProps) {
  const state = usePriorityScanLoadingControlState({ load });
  const { tr, recordChanges, canManagePriority, activeConfigs, activeConfig, moveMutation, openEditor, busy } = state;

  // Read-only roles see the saved priority but get no controls that change it.
  if (!recordChanges.allowed) {
    if (!activeConfig) return null;
    return (
      <div className="flex items-center gap-2 text-sm" data-testid={`priority-config-readonly-${load.id}`}>
        <PriorityScanColorLetter color={activeConfig.color} size="sm" />
        {tr("priorityNumber", { priority: activeConfig.priority })}
      </div>
    );
  }

  const renderPriorityAction = () =>
    activeConfig ? (
      <>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="gap-2"
          onClick={openEditor}
          disabled={busy}
          data-testid={`button-priority-config-${load.id}`}
          title={canManagePriority ? tr("editPriorityTitle") : tr("editColorTitle")}
        >
          <PriorityScanColorLetter color={activeConfig.color} size="sm" />
          {canManagePriority ? tr("priorityNumber", { priority: activeConfig.priority }) : tr("editColor")}
        </Button>
        {canManagePriority && (
          <>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8"
              onClick={() => moveMutation.mutate(activeConfig.priority - 1)}
              disabled={busy || activeConfig.priority <= 1}
              data-testid={`button-priority-up-${load.id}`}
              title={tr("moveUp")}
            >
              <ArrowUp className="h-3.5 w-3.5" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8"
              onClick={() => moveMutation.mutate(activeConfig.priority + 1)}
              disabled={busy || activeConfig.priority >= activeConfigs.length}
              data-testid={`button-priority-down-${load.id}`}
              title={tr("moveDown")}
            >
              <ArrowDown className="h-3.5 w-3.5" />
            </Button>
          </>
        )}
      </>
    ) : (
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={openEditor}
        disabled={busy || !load.proformaIdUsed}
        data-testid={`button-set-priority-${load.id}`}
        title={load.proformaIdUsed ? tr("addToQueue") : tr("linkProformaFirst")}
      >
        <Palette className="h-4 w-4 me-1.5" />
        {canManagePriority ? tr("setPriority") : tr("setColor")}
      </Button>
    );
  return (
    <>
      <div className="flex items-center gap-1">{renderPriorityAction()}</div>
      <PriorityScanLoadingDialog load={load} state={state} />
    </>
  );
}
