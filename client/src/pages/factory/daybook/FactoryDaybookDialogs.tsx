import type { DaybookEntry } from "@/pages/factory/daybook/types";
/**
 * Every modal the Factory Daybook transactions tab owns: edit entry, view
 * details, void voucher, hard delete and the cascading container cost edit.
 *
 * Behaviour is unchanged from the inline markup — in particular the
 * voucher-backed edit still hides the amount fields and syncs the description
 * to the linked voucher, and both destructive flows still go through the admin
 * override wrapper where they did before.
 */
import { AlertTriangle, Pencil } from "lucide-react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { FactoryDocumentCompareButton } from "../document-price-comparison/FactoryDocumentPriceComparison";
import { daybookComparisonOrderId } from "./daybookComparisonOrder";
import { Label } from "@/components/ui/label";
import { formatNumber } from "@/lib/format";
import { formatDaybookDescription } from "./daybookUtils";
import { DaybookEntryReferenceDialog } from "./DaybookEntryReferenceDialog";
import { ViewEntryModal } from "./ViewEntryModal";
import { FactoryDaybookCostCenters } from "./FactoryDaybookCostCenters";
import type { FactoryDaybookModel } from "./useFactoryDaybookModel";
import { COST_EDIT_TX_LABELS, EditEntryDialog } from "./EditEntryDialog";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryBooksCatalog } from "@/i18n/catalog/factory-books";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormNumberField } from "@/components/form-dialog/FormDialogFields";
import { useLinkedDialogForm } from "@/components/form-dialog/useFormDialogForm";

/** The form exists only while an entry's cost is being edited. */
function CostEditDialog({ model }: { model: FactoryDaybookModel }) {
  return model.costEditEntry && <CostEditForm model={model} entry={model.costEditEntry} />;
}

function CostEditForm({ model, entry }: { model: FactoryDaybookModel; entry: DaybookEntry }) {
  const { t, tNode } = useModuleTranslation(factoryBooksCatalog);
  const form = useLinkedDialogForm({ amount: model.costEditAmount });
  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        if (!open) model.setCostEditEntry(null);
      }}
      form={form}
      title={
        <span className="flex items-center gap-2">
          <Pencil className="h-4 w-4 text-warning-soft-foreground" />
          {t("factory-books.editContainerCost")}
        </span>
      }
      description={`${COST_EDIT_TX_LABELS[entry.txType] || entry.txType} — ${entry.description}`}
      onSubmit={() => {
        model.costEditMutation.mutate({
          entryId: entry.id,
          newAmount: model.costEditAmount,
          reason: "Factory daybook cost edit confirmed by the operator",
        });
      }}
      submit={{
        disabled: !model.costEditAmount,
        label: t("factory-books.saveRecalculate"),
        pendingLabel: t("factory-books.saving"),
        testId: "button-submit-cost-edit",
      }}
      pending={model.costEditMutation.isPending}
      cancel={{ label: t("factory-books.cancel"), testId: "button-cancel-cost-edit" }}
      otherErrors="caller"
      contentClassName="max-w-md"
      contentTestId="dialog-cost-edit-daybook"
    >
      <div className="rounded-md border bg-warning-soft text-warning-soft-foreground p-3 text-sm space-y-1">
        <div className="flex items-start gap-2">
          <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
          <ThisWillCascadeToSection
            isBaseMaterial={entry.txType === "OFFLOAD_RAW_STOCK"}
            isDuty={entry.txType === "DUTY"}
          />
        </div>
      </div>
      <div>
        <Label className="text-sm font-medium">
          {tNode("factory-books.currentAmount", { currencyCode: entry.currencyCode })}
        </Label>
        <div className="text-sm text-muted-foreground font-mono mt-0.5">
          {formatNumber(parseFloat(entry.amountCurrency || "0"))} {entry.currencyCode}
        </div>
      </div>
      <FormNumberField
        control={form.control}
        name="amount"
        label={tNode("factory-books.newAmount", { currencyCode: entry.currencyCode })}
        onValueChange={model.setCostEditAmount}
        inputProps={{ step: "0.01", min: "0", placeholder: t("factory-books.enterCorrectedAmount") }}
        testId="input-cost-edit-amount"
      />
    </FormDialog>
  );
}

function ThisWillCascadeToSection({ isBaseMaterial, isDuty }: { isBaseMaterial: boolean; isDuty: boolean }) {
  const { t } = useModuleTranslation(factoryBooksCatalog);
  return (
    <div className="space-y-1">
      <p className="font-medium">{t("factory-books.thisWillCascadeTo")}</p>
      <p>{t("factory-books.savingUpdatesTheRaw")}</p>
      {isBaseMaterial && <p>{t("factory-books.editingTheTotalCost")}</p>}
      {isDuty && <p>{t("factory-books.onlyConfirmedDutyCan")}</p>}
    </div>
  );
}

export function FactoryDaybookDialogs({ model }: { model: FactoryDaybookModel }) {
  return model.showAmounts ? <FinancialDaybookDialogs model={model} /> : <DaybookEntryReferenceDialog model={model} />;
}

function FinancialDaybookDialogs({ model }: { model: FactoryDaybookModel }) {
  const { t } = useModuleTranslation(factoryBooksCatalog);
  const { viewEntry, voidEntry, deleteEntry } = model;
  const comparisonOrderId = viewEntry ? daybookComparisonOrderId(viewEntry) : null;
  return (
    <>
      <EditEntryDialog model={model} />

      {/* View Details Modal */}
      <Dialog
        open={viewEntry !== null}
        onOpenChange={(open) => {
          if (!open) model.setViewEntry(null);
        }}
      >
        <DialogContent
          className="w-full max-w-[95vw] md:max-w-4xl max-h-[90dvh] overflow-y-auto"
          data-testid="dialog-view-entry"
        >
          {viewEntry && (
            <div className="space-y-4">
              <ViewEntryModalSection viewEntry={viewEntry} model={model} />
              {comparisonOrderId !== null && (
                <div className="flex justify-end">
                  <FactoryDocumentCompareButton kind="invoice" id={comparisonOrderId} />
                </div>
              )}
              <FactoryDaybookCostCenters entry={viewEntry} />
            </div>
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        returnFocusOnCancel
        open={voidEntry !== null}
        onOpenChange={(open) => {
          if (!open) model.setVoidEntry(null);
        }}
        title={t("factory-books.voidVoucher")}
        description={
          <>
            {voidEntry?.description?.startsWith("FX agent payment:") ||
            voidEntry?.description === "FX agent EUR settlement to USD beneficiary"
              ? t("factory-books.theUsdPaymentAnd")
              : t("factory-books.thisWillReverseAll")}
            {voidEntry && <span className="block mt-2 font-medium text-foreground">{voidEntry.description}</span>}
          </>
        }
        tone="destructive"
        confirmText={t("factory-books.voidVoucher2")}
        loading={model.voidMutation.isPending}
        confirmDisabled={!voidEntry}
        confirmButtonTestId="button-confirm-void"
        cancelButtonTestId="button-cancel-void"
        data-testid="dialog-void-voucher"
        onConfirm={() =>
          model.wrapAdminAction(() => {
            if (voidEntry) model.voidMutation.mutate(voidEntry.id);
          }, t("factory-books.voidEntry"))
        }
      />
      <ConfirmDialog
        returnFocusOnCancel
        open={deleteEntry !== null}
        onOpenChange={(open) => {
          if (!open) model.setDeleteEntry(null);
        }}
        title={
          deleteEntry?.txType.startsWith("PRODUCTION_TARGET_")
            ? t("factory-books.removeBonusPaymentAnd")
            : t("factory-books.permanentlyDeleteThisEntry")
        }
        description={
          <>
            {deleteEntry?.txType.startsWith("PRODUCTION_TARGET_")
              ? t("factory-books.thisRemovesThePosted")
              : t("factory-books.thisWillPermanentlyRemove")}
            {deleteEntry && (
              <span className="block mt-2 font-medium text-foreground">{formatDaybookDescription(deleteEntry)}</span>
            )}
          </>
        }
        tone="destructive"
        confirmText={
          deleteEntry?.txType.startsWith("PRODUCTION_TARGET_")
            ? t("factory-books.reverseRemove")
            : t("factory-books.deleteEntry")
        }
        loading={model.deleteMutation.isPending}
        confirmDisabled={!deleteEntry}
        confirmButtonTestId="button-confirm-delete"
        cancelButtonTestId="button-cancel-delete"
        data-testid="dialog-delete-entry"
        onConfirm={async () => {
          if (deleteEntry) await model.deleteMutation.mutateAsync(deleteEntry.id);
        }}
      />

      <CostEditDialog model={model} />
    </>
  );
}

function ViewEntryModalSection({ viewEntry, model }: { viewEntry: DaybookEntry; model: FactoryDaybookModel }) {
  return (
    <ViewEntryModal
      entry={viewEntry}
      onClose={() => model.setViewEntry(null)}
      onNavigate={model.navigate}
      formatDisplayDate={model.formatDisplayDate}
    />
  );
}
