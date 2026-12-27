import { Button } from "@/components/ui/button";
import { CalendarClock, SlidersHorizontal, Loader2, LockKeyhole, MessageCircle } from "lucide-react";
import { ExportButton } from "@/components/export/ReportExportMenu";
import { useFactoryProductionTargetsState } from "./useFactoryProductionTargetsState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

function renderWhatsappAction(
  sendWhatsappMutation: import("@tanstack/react-query").UseMutationResult<
    void,
    import("@/lib/clientError").ClientErrorLike,
    void,
    unknown
  >
) {
  return sendWhatsappMutation.isPending ? (
    <Loader2 className="me-2 h-4 w-4 animate-spin" />
  ) : (
    <MessageCircle className="me-2 h-4 w-4" />
  );
}

type ProductionTargetsHeroActionsProps = Pick<
  ReturnType<typeof useFactoryProductionTargetsState>,
  | "busy"
  | "endProductionMutation"
  | "exportWeeklyMutation"
  | "finalized"
  | "periodType"
  | "rows"
  | "sendWhatsappMutation"
  | "setDefaultsEditorOpen"
  | "setEditorOpen"
  | "setExcelRangeOpen"
  | "setPeriodType"
  | "tr"
>;

function SendWhatsappButton({
  tr,
  sendWhatsappMutation,
  disabled,
}: Pick<ProductionTargetsHeroActionsProps, "tr" | "sendWhatsappMutation"> & { disabled: boolean }) {
  return (
    <Button
      variant="outline"
      className="pt-btn-wa"
      onClick={() => sendWhatsappMutation.mutate()}
      disabled={disabled}
      data-testid="button-send-production-whatsapp"
    >
      {renderWhatsappAction(sendWhatsappMutation)}
      {sendWhatsappMutation.isPending ? tr("sendingWhatsappImage") : tr("sendWhatsappImage")}
    </Button>
  );
}

function EditTargetsButton({
  periodType,
  setPeriodType,
  setEditorOpen,
  tr,
  disabled,
}: Pick<ProductionTargetsHeroActionsProps, "periodType" | "setPeriodType" | "setEditorOpen" | "tr"> & {
  disabled: boolean;
}) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return (
    <Button
      className="pt-btn-primary"
      onClick={() => {
        if (periodType !== "daily") {
          setPeriodType("daily");
          return;
        }
        setEditorOpen(true);
      }}
      disabled={disabled}
      title={periodType === "daily" ? undefined : t("factory-production.periodTargetsAreA")}
      data-testid="button-edit-production-targets"
    >
      <SlidersHorizontal className="me-2 h-4 w-4" />
      {periodType === "daily" ? tr("editTargets") : t("factory-production.editDailyTargets")}
    </Button>
  );
}

function EndProductionButton({
  tr,
  endProductionMutation,
  disabled,
}: Pick<ProductionTargetsHeroActionsProps, "tr" | "endProductionMutation"> & { disabled: boolean }) {
  return (
    <Button
      variant="outline"
      className="pt-btn-gold"
      onClick={() => endProductionMutation.mutate()}
      disabled={disabled}
      data-testid="button-end-production"
    >
      {endProductionMutation.isPending ? (
        <Loader2 className="me-2 h-4 w-4 animate-spin" />
      ) : (
        <LockKeyhole className="me-2 h-4 w-4" />
      )}
      {endProductionMutation.isPending ? tr("endingProduction") : tr("endProduction")}
    </Button>
  );
}

export function ProductionTargetsHeroActions({
  periodType,
  setDefaultsEditorOpen,
  rows,
  busy,
  tr,
  exportWeeklyMutation,
  setExcelRangeOpen,
  setPeriodType,
  setEditorOpen,
  finalized,
  sendWhatsappMutation,
  endProductionMutation,
}: ProductionTargetsHeroActionsProps) {
  const unavailable = rows.length === 0 || busy;
  return (
    <>
      {periodType === "daily" && (
        <Button
          variant="outline"
          onClick={() => setDefaultsEditorOpen(true)}
          disabled={unavailable}
          data-testid="button-edit-production-default-targets"
        >
          <CalendarClock className="me-2 h-4 w-4" />
          {tr("defaultTargets")}
        </Button>
      )}

      <ExportButton
        kind="excel"
        variant="outline"
        label={exportWeeklyMutation.isPending ? tr("exportingWeeklyExcel") : tr("exportProductionExcel")}
        onClick={() => setExcelRangeOpen(true)}
        disabled={busy}
        title={tr("weeklyExcelTooltip")}
        data-testid="button-export-production-weekly-excel"
      />

      <EditTargetsButton
        periodType={periodType}
        setPeriodType={setPeriodType}
        setEditorOpen={setEditorOpen}
        tr={tr}
        disabled={finalized || unavailable}
      />

      {periodType === "daily" && (
        <SendWhatsappButton tr={tr} sendWhatsappMutation={sendWhatsappMutation} disabled={unavailable} />
      )}

      {periodType === "daily" && (
        <EndProductionButton
          tr={tr}
          endProductionMutation={endProductionMutation}
          disabled={finalized || unavailable}
        />
      )}
    </>
  );
}
