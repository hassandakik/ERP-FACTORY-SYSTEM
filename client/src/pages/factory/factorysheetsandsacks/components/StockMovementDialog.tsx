/**
 * Add or deduct pieces of a sheets-and-sacks item (by packs or by pieces), on
 * FormDialog. RestockDialog and DeductDialog are this dialog in each mode.
 */
import { saveErrorToast } from "@/lib/saveErrorToast";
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
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog, factoryStockText } from "@/i18n/catalog/factory-stock";
import { saveErrorToast } from "@/lib/saveErrorToast";

const movementSchema = z.object({
  packs: numberText({ optional: true, nonNegative: true, integer: true }),
  pieces: numberText({ optional: true, nonNegative: true, integer: true }),
  notes: optionalText(),
});

const MODES = {
  restock: {
    route: "restock",
    title: (name: string) => factoryStockText("factory-stock.addStock", { name: String(name) }),
    get packsLabel() {
      return factoryStockText("factory-stock.packsToAdd");
    },
    piecesLabel: (hasPacks: boolean) =>
      hasPacks ? factoryStockText("factory-stock.orPiecesToAdd") : factoryStockText("factory-stock.piecesToAdd"),
    get totalLabel() {
      return factoryStockText("factory-stock.newTotalAfterAdd");
    },
    get notesPlaceholder() {
      return factoryStockText("factory-stock.eGNewDeliveryFrom");
    },
    submit: (pcs: number) =>
      factoryStockText("factory-stock.add", {
        value: String(
          pcs > 0
            ? factoryStockText("factory-stock.pcs2", { pcs: String(formatCount(pcs)) })
            : factoryStockText("factory-stock.stock")
        ),
      }),
    get failed() {
      return factoryStockText("factory-stock.restockFailed");
    },
    get done() {
      return factoryStockText("factory-stock.stockAdded");
    },
    doneText: (pcs: number, name: string) =>
      factoryStockText("factory-stock.pcsAddedTo", { pcs: String(formatCount(pcs)), name: String(name) }),
  },
  deduct: {
    route: "deduct",
    title: (name: string) => factoryStockText("factory-stock.deductFrom", { name: String(name) }),
    get packsLabel() {
      return factoryStockText("factory-stock.packsToDeduct");
    },
    piecesLabel: (hasPacks: boolean) =>
      hasPacks ? factoryStockText("factory-stock.orPiecesToDeduct") : factoryStockText("factory-stock.piecesToDeduct"),
    get totalLabel() {
      return factoryStockText("factory-stock.remainingAfterDeduction");
    },
    get notesPlaceholder() {
      return factoryStockText("factory-stock.eGUsedInProduction");
    },
    submit: (pcs: number) =>
      pcs > 0
        ? factoryStockText("factory-stock.deductPcs", { pcs: formatCount(pcs) })
        : factoryStockText("factory-stock.deduct"),
    get failed() {
      return factoryStockText("factory-stock.deductionFailed");
    },
    get done() {
      return factoryStockText("factory-stock.deductionRecorded");
    },
    doneText: (pcs: number, name: string) =>
      factoryStockText("factory-stock.pcsRemovedFrom", { pcs: String(formatCount(pcs)), name: String(name) }),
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
  const { t } = useModuleTranslation(factoryStockCatalog);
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
      return res.json();
    },
    onSuccess: (_result, body) => {
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/sheets-sacks"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/sheets-sacks/log"] });
      toast({ title: text.done, description: text.doneText(body.pieces, item.name) });
      onClose();
    },
    onError: saveErrorToast(toast, { title: text.failed }),
  });
  const renderFormTextareaField = () => (
    <FormDialog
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
      <CurrentStockSection currentQty={currentQty} />
      {hasPacks && (
        <FormNumberField
          control={form.control}
          name="packs"
          label={
            <>
              {text.packsLabel}{" "}
              <span className="text-muted-foreground text-xs">
                {factoryStockText("factory-stock.pcsPack", { count: item.pcsPerPack })}
              </span>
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
        <PcsSection mode={mode} emptied={emptied} after={after} />
      </div>
      <FormTextareaField
        control={form.control}
        name="notes"
        label={
          <>
            {t("factory-stock.reasonNotes")}{" "}
            <span className="text-muted-foreground text-xs">{t("factory-stock.optional")}</span>
          </>
        }
        textareaProps={{ placeholder: text.notesPlaceholder, className: "resize-none", rows: 2 }}
      />
    </FormDialog>
  );
  return renderFormTextareaField();
}

function CurrentStockSection({ currentQty }: { currentQty: number }) {
  const { t, tNode } = useModuleTranslation(factoryStockCatalog);
  return (
    <div className="rounded-md bg-muted/50 px-3 py-2 flex items-center justify-between text-sm">
      <span className="text-muted-foreground">{t("factory-stock.currentStock2")}</span>
      <span className="font-mono font-semibold">
        {tNode("factory-stock.pcs3", { currentQty: formatCount(currentQty) })}
      </span>
    </div>
  );
}

function PcsSection({ mode, emptied, after }: { mode: keyof typeof MODES; emptied: boolean; after: number }) {
  const { tNode } = useModuleTranslation(factoryStockCatalog);
  return (
    <span
      className={`font-mono font-semibold ${
        mode === "restock" ? "text-success-soft-foreground" : emptied ? "text-destructive" : ""
      }`}
    >
      {tNode("factory-stock.pcs4", { after: formatCount(after) })}
    </span>
  );
}
