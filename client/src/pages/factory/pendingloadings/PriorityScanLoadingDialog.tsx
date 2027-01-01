/** Chooses the scan color of one loading and, for managers, its place in the queue. */
import { Trash2 } from "lucide-react";

import { confirmAction } from "@/components/ConfirmHost";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormSelectField } from "@/components/form-dialog/FormDialogFields";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { voidAsync } from "@/lib/voidAsync";
import {
  PRIORITY_SCAN_COLORS,
  getPriorityScanLetter,
  getPriorityScanLetterInk,
  isApprovedPriorityScanColor,
} from "@shared/priorityScanColors";
import {
  normalizeColorKey,
  type PriorityScanLoadingControlProps,
  type usePriorityScanLoadingControlState,
} from "./usePriorityScanLoadingControlState";

type DialogProps = PriorityScanLoadingControlProps & {
  state: ReturnType<typeof usePriorityScanLoadingControlState>;
};

export function PriorityScanLoadingDialog({ load, state }: DialogProps) {
  const { tr, form, busy, config, canManagePriority, keepsLegacyColor, maxSelectablePriority, saveMutation } = state;
  const saveLabel = config ? tr("savePriority") : tr("addToQueue");
  return (
    <FormDialog
      open={state.dialogOpen}
      onOpenChange={(open) => !busy && state.setDialogOpen(open)}
      form={form}
      title={tr("dialogTitle", { orderId: load.id })}
      description={tr(canManagePriority ? "dialogDescription" : "colorOnlyDialogDescription", {
        customer: load.customerName,
      })}
      // The opener has just filled the form with the saved color and place.
      resetValues={() => form.getValues()}
      onSubmit={({ color, priority }) =>
        saveMutation.mutateAsync({
          color: keepsLegacyColor ? undefined : color,
          priority: canManagePriority ? Number(priority) : undefined,
        })
      }
      pending={busy}
      submit={{
        disabled: !load.proformaIdUsed || state.selectedColorInUse || !state.canSaveColor,
        label: canManagePriority ? saveLabel : tr("saveColor"),
        pendingLabel: tr("saving"),
        testId: `button-save-priority-${load.id}`,
      }}
      cancel={{ label: tr("cancel") }}
      otherErrors="caller"
      contentClassName="max-w-md"
      bodyClassName="gap-5"
      extraActions={config && canManagePriority && <RemovePriorityButton load={load} state={state} />}
    >
      {!load.proformaIdUsed && (
        <div className="rounded-md border border-warning-soft-border bg-warning-soft px-3 py-2 text-sm text-warning-soft-foreground">
          {tr("linkProformaWarning")}
        </div>
      )}
      <PriorityColorChoice load={load} state={state} />
      {canManagePriority && (
        <FormSelectField
          control={form.control}
          name="priority"
          label={tr("queuePosition")}
          description={tr("autoAdvanceHint")}
          testId={`select-priority-${load.id}`}
          options={Array.from({ length: maxSelectablePriority }, (_, index) => ({
            value: String(index + 1),
            label: tr("priorityNumber", { priority: index + 1 }),
          }))}
        />
      )}
    </FormDialog>
  );
}

function PriorityColorChoice({ load, state }: DialogProps) {
  const { tr, config, selectedColor, selectedColorInUse, selectPreset, usedColorKeys } = state;
  return (
    <div className="space-y-2">
      <Label>{tr("priorityColorLabel")}</Label>
      <div className="flex flex-wrap items-center gap-2">
        {PRIORITY_SCAN_COLORS.map((color) => {
          const unavailable = usedColorKeys.has(normalizeColorKey(color));
          const selected = normalizeColorKey(selectedColor) === normalizeColorKey(color);
          return (
            <button
              key={color}
              type="button"
              className={`h-8 w-8 inline-flex items-center justify-center rounded-full border-2 font-bold text-sm transition-transform ${selected ? "border-foreground scale-110" : "border-border"} ${unavailable ? "opacity-30 cursor-not-allowed" : "hover:scale-105"}`}
              style={{ backgroundColor: color, color: getPriorityScanLetterInk(color) }}
              onClick={() => selectPreset(color)}
              disabled={unavailable}
              aria-label={tr("useColor", { color })}
              title={unavailable ? tr("colorUsed") : `${getPriorityScanLetter(color)} · ${color}`}
            >
              <span aria-hidden="true">{getPriorityScanLetter(color)}</span>
            </button>
          );
        })}
        <Badge variant="outline" className="font-mono text-xs" aria-live="polite">
          {getPriorityScanLetter(selectedColor) ? `${getPriorityScanLetter(selectedColor)} · ` : ""}
          {selectedColor.toUpperCase()}
        </Badge>
      </div>
      {config?.color && !isApprovedPriorityScanColor(config.color) && (
        <p className="text-xs text-muted-foreground" data-testid={`legacy-priority-color-${load.id}`}>
          {tr("legacyPriorityColorNotice", { color: config.color })}
        </p>
      )}
      {selectedColorInUse && <p className="text-xs text-destructive">{tr("colorAlreadyAssigned")}</p>}
    </div>
  );
}

function RemovePriorityButton({ load, state: { tr, busy, removeMutation } }: DialogProps) {
  return (
    <Button
      type="button"
      variant="ghost"
      className="text-destructive hover:text-destructive sm:me-auto"
      onClick={voidAsync(async () => {
        const confirmed = await confirmAction({
          title: tr("removePriority") + "?",
          confirmText: tr("removePriority"),
          tone: "destructive",
        });
        if (confirmed) removeMutation.mutate();
      })}
      disabled={busy}
      data-testid={`button-remove-priority-${load.id}`}
    >
      <Trash2 className="h-4 w-4 me-1.5" />
      {tr("removePriority")}
    </Button>
  );
}
