import { ViewUsdText } from "@/components/ViewUsd";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import type { SpOffloadContainer } from "./spOffloadDialogTypes";
import { useSpOffloadDialogModel, deriveSpOffloadDialogView } from "./SpOffloadDialogModel";
import { SpOffloadDialogPostingPreview } from "./SpOffloadDialogPostingPreview";
import { SpOffloadLandedCharges } from "./SpOffloadLandedCharges";
import { FreshStartOffloadFields } from "./FreshStartOffloadFields";
import { formatNumber } from "@/lib/format/numbers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { offloadCatalog } from "@/i18n/catalog/offload";
import { FormDialog } from "@/components/form-dialog/FormDialog";
export { fmt2 } from "./SpOffloadLandedCharges";

export interface SpOffloadDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  container: SpOffloadContainer | null;
  onSuccess?: () => void;
}

export function SpOffloadDialog({ open, onOpenChange, container, onSuccess }: SpOffloadDialogProps) {
  const { t, tNode } = useModuleTranslation(offloadCatalog);
  const sp = useSpOffloadDialogModel({ open, onOpenChange, container, onSuccess });

  if (!container) return null;
  const costs = deriveSpOffloadDialogView({ container, sp });

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      form={sp.form}
      // The form is emptied for each container as the dialog opens.
      resetValues={() => sp.form.getValues()}
      submit={{
        whenInvalid: true,
        label: sp.freshStartOtw ? t("offload.offloadContainer") : t("offload.confirmOffload"),
        disabled: sp.freshStartOtw && !sp.canSubmitFreshStart,
        hidden: !sp.recordChanges.allowed,
        testId: "button-sp-confirm-offload",
      }}
      onSubmit={() => sp.offloadMutation.mutateAsync()}
      submitKey="none"
      otherErrors="caller"
      title={tNode("offload.offloadContainerLabel", {
        freshStartOtw: sp.freshStartOtw && container.containerNumber,
      })}
      description={
        <>
          {sp.freshStartOtw ? t("offload.enterChargesSelectPayment") : container.supplierName}
          {!sp.freshStartOtw && container.containerNumber ? ` · ${container.containerNumber}` : ""}
          {!sp.freshStartOtw && ` · ${container.invoiceNumber}`}
        </>
      }
      cancel={{ label: t("offload.cancel") }}
      pending={sp.offloadMutation.isPending}
      contentClassName={
        sp.freshStartOtw ? "max-w-lg max-h-[90vh] overflow-y-auto" : "max-w-2xl max-h-[90vh] overflow-y-auto"
      }
    >
      <div className="space-y-5">
        {sp.freshStartOtw ? (
          <FreshStartOffloadFields sp={sp} costs={costs} />
        ) : (
          <>
            {/* Offload Location */}
            <div>
              <Label htmlFor="sp-offload-location">{t("offload.offloadLocation")}</Label>
              <Select value={sp.selectedLocationId} onValueChange={sp.setSelectedLocationId}>
                <SelectTrigger id="sp-offload-location" className="mt-1" data-testid="select-sp-offload-location">
                  <SelectValue placeholder={t("offload.selectALocation")} />
                </SelectTrigger>
                <SelectContent>
                  {sp.locationsList.map((l) => (
                    <SelectItem key={l.id} value={String(l.id)}>
                      {l.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Offload Date */}
            <div className="flex items-center gap-4">
              <OffloadDateSection sp={sp} />
              <div className="text-sm text-muted-foreground pt-5">
                {t("offload.linesAndUnits", {
                  count: (container.lines || []).length,
                  quantity: formatNumber(costs.totalQty, { maximumFractionDigits: 2 }),
                })}
              </div>
            </div>

            <Separator />

            {/* Landed Charges */}
            <SpOffloadLandedCharges costs={costs} sp={sp} container={container} />

            {/* Cost Summary */}
            <OffloadCostSummary costs={costs} />

            <Separator />

            <SpOffloadDialogPostingPreview sp={sp} costs={costs} container={container} />
          </>
        )}
      </div>
    </FormDialog>
  );
}

function OffloadDateSection({ sp }: { sp: ReturnType<typeof useSpOffloadDialogModel> }) {
  const { t } = useModuleTranslation(offloadCatalog);
  return (
    <div className="flex-1">
      <Label htmlFor="sp-offload-date">{t("offload.offloadDate")}</Label>
      <Input
        id="sp-offload-date"
        type="date"
        value={sp.offloadDate}
        onChange={(e) => sp.setOffloadDate(e.target.value)}
        className="mt-1"
        data-testid="input-sp-offload-date"
      />
    </div>
  );
}

function OffloadCostSummary({ costs }: { costs: ReturnType<typeof deriveSpOffloadDialogView> }) {
  const { t } = useModuleTranslation(offloadCatalog);
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-md border border-border bg-muted/20 p-3">
      <div>
        <p className="text-xs text-muted-foreground">{t("offload.baseCost")}</p>
        <ViewUsdText as="p" className="font-semibold text-sm" value={costs.totalBaseCost} />
      </div>
      <div>
        <p className="text-xs text-muted-foreground">{t("offload.landedCharges")}</p>
        <ViewUsdText as="p" className="font-semibold text-sm" value={costs.totalLandedCost} />
      </div>
      <div>
        <p className="text-xs text-muted-foreground">{t("offload.finalStockCost")}</p>
        <ViewUsdText as="p" className="font-semibold text-sm" value={costs.totalFinalCost} />
      </div>
      <div>
        <p className="text-xs text-muted-foreground">{t("offload.otwReversal")}</p>
        <ViewUsdText as="p" className="font-semibold text-sm" value={costs.invoiceTotal} />
      </div>
    </div>
  );
}
