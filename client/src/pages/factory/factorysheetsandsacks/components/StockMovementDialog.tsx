/**
 * Add or deduct pieces of a sheets-and-sacks item (by packs or by pieces), on
 * FormDialog. RestockDialog and DeductDialog are this dialog in each mode.
 */
import { useMutation } from "@tanstack/react-query";
import { z } from "zod";

import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormNumberField, FormTextareaField } from "@/components/form-dialog/FormDialogFields";
import { numberText, optionalText } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { formatCount } from "@/lib/format/numbers";

import type { SheetsAndSacksItem } from "../types";

const movementSchema = z.object({
  packs: numberText({ optional: true, nonNegative: true, integer: true }),
  pieces: numberText({ optional: true, nonNegative: true, integer: true }),
  notes: optionalText(),
});

const MODES = {
  restock: {
    route: "restock",
    title: (name: string) => `Add Stock — ${name}`,
    packsLabel: "Packs to add",
    piecesLabel: (hasPacks: boolean) => (hasPacks ? "Or pieces to add" : "Pieces to add"),
    totalLabel: "New total after add",
    notesPlaceholder: "e.g. New delivery from supplier",
    submit: (pcs: number) => `Add ${pcs > 0 ? `${formatCount(pcs)} pcs` : "Stock"}`,
    failed: "Restock failed",
    done: "Stock added",
    doneText: (pcs: number, name: string) => `${formatCount(pcs)} pcs added to ${name}`,
  },
  deduct: {
    route: "deduct",
    title: (name: string) => `Deduct from ${name}`,
    packsLabel: "Packs to deduct",
    piecesLabel: (hasPacks: boolean) => (hasPacks ? "Or pieces to deduct" : "Pieces to deduct"),
    totalLabel: "Remaining after deduction",
    notesPlaceholder: "e.g. Used in production batch #42",
    submit: (pcs: number) => `Deduct ${pcs > 0 ? `${formatCount(pcs)} pcs` : ""}`.trim(),
    failed: "Deduction failed",
    done: "Deduction recorded",
    doneText: (pcs: number, name: string) => `${formatCount(pcs)} pcs removed from ${name}`,
  },
} as const;

export function StockMovementDialog({
  mode,
  open,
  onClose,
  item,
}: {
  mode: keyof typeof MODES;
  open: boolean;
  onClose: () => void;
  item: SheetsAndSacksItem;
}) {
  const text = MODES[mode];
  const { toast } = useToast();
  const recordChanges = useExistingRecordChangeAccess();
  const hasPacks = item.pcsPerPack != null && item.pcsPerPack > 0;
  const form = useFormDialogForm(movementSchema, { packs: "", pieces: "", notes: "" });
  const [packs, pieces] = form.watch(["packs", "pieces"]);
  const byPacks = hasPacks && packs !== "";
  const pcs = byPacks ? (parseInt(packs) || 0) * (item.pcsPerPack as number) : parseInt(pieces) || 0;
  const currentQty = parseFloat(item.quantity || "0");
  const after = mode === "restock" ? currentQty + pcs : Math.max(0, currentQty - pcs);
  const emptied = mode === "deduct" && after === 0 && pcs > 0;

  const mutation = useMutation({
    mutationFn: async (body: { pieces: number; packs: number | null; notes: string | null }) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const res = await apiRequest("PATCH", `/api/factory/sheets-sacks/${item.id}/${text.route}`, body);
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || text.failed);
      }
      return res.json();
    },
    onSuccess: (_result, body) => {
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/sheets-sacks"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/sheets-sacks/log"] });
      toast({ title: text.done, description: text.doneText(body.pieces, item.name) });
      onClose();
    },
    onError: (e: Error) => toast({ title: text.failed, description: e.message, variant: "destructive" }),
  });
  const renderFormTextareaField = () => <FormDialog
      open={open}
      onOpenChange={(next) => !next && onClose()}
      form={form}
      title={text.title(item.name)}
      onSubmit={(values) =>
        mutation.mutateAsync({
          pieces: pcs,
          packs: byPacks ? parseInt(values.packs) || 0 : null,
          notes: values.notes || null,
        })
      }
      pending={mutation.isPending}
      submitDisabled={pcs <= 0}
      submitLabel={text.submit(pcs)}
      submitVariant={mode === "deduct" ? "destructive" : undefined}
      otherErrors="caller"
      contentClassName="max-w-sm"
    >
      <div className="rounded-md bg-muted/50 px-3 py-2 flex items-center justify-between text-sm">
        <span className="text-muted-foreground">Current stock</span>
        <span className="font-mono font-semibold">{formatCount(currentQty)} pcs</span>
      </div>
      {hasPacks && (
        <FormNumberField
          control={form.control}
          name="packs"
          label={
            <>
              {text.packsLabel} <span className="text-muted-foreground text-xs">(× {item.pcsPerPack} pcs/pack)</span>
            </>
          }
          onValueChange={(value) =>
            form.setValue("pieces", value === "" ? "" : String((parseInt(value) || 0) * (item.pcsPerPack as number)))
          }
          inputProps={{ min: "0", step: "1", placeholder: "0" }}
        />
      )}
      <FormNumberField
        control={form.control}
        name="pieces"
        label={text.piecesLabel(hasPacks)}
        onValueChange={() => {
          if (hasPacks) form.setValue("packs", "");
        }}
        inputProps={{ min: "0", step: "1", placeholder: "0", readOnly: byPacks }}
      />
      <div
        className={`rounded-md px-3 py-2 flex items-center justify-between text-sm ${
          mode === "restock" ? "bg-success-soft" : emptied ? "bg-destructive/10" : "bg-muted/50"
        }`}
      >
        <span className="text-muted-foreground">{text.totalLabel}</span>
        <span
          className={`font-mono font-semibold ${
            mode === "restock" ? "text-success-soft-foreground" : emptied ? "text-destructive" : ""
          }`}
        >
          {formatCount(after)} pcs
        </span>
      </div>
      <FormTextareaField
        control={form.control}
        name="notes"
        label={
          <>
            Reason / Notes <span className="text-muted-foreground text-xs">(optional)</span>
          </>
        }
        textareaProps={{ placeholder: text.notesPlaceholder, className: "resize-none", rows: 2 }}
      />
    </FormDialog>;
  return (
    renderFormTextareaField()
  );
}
