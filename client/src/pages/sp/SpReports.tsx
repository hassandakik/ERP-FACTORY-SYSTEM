import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
import { ViewUsd } from "@/components/ViewUsd";
import { QuietPageHeader } from "@/components/QuietPageHeader";
import { useForm } from "react-hook-form";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { useSpReportsState } from "./useSpReportsState";
import { SpReportsTabsSection } from "./SpReportsTabsSection";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { spCatalog } from "@/i18n/catalog/sp";

type ReportsState = ReturnType<typeof useSpReportsState>;

function ProfitCorrectionFields({
  correctedProfit,
  setCorrectedProfit,
  correctionReason,
  setCorrectionReason,
  developerCorrection,
}: Pick<
  ReportsState,
  "correctedProfit" | "setCorrectedProfit" | "correctionReason" | "setCorrectionReason" | "developerCorrection"
>) {
  const { t, tNode } = useModuleTranslation(spCatalog);
  return (
    <div className="space-y-3">
      <div className="text-sm">
        {t("sp.originalProfit")} <ViewUsd value={developerCorrection?.sourceNetProfit} />
      </div>
      <label className="block text-sm font-medium" htmlFor="sp-correct-net-profit">
        {t("sp.correctFinalProfitUsd")}
      </label>
      <NumericInput
        id="sp-correct-net-profit"
        step="0.01"
        value={correctedProfit}
        onChange={(event) => setCorrectedProfit(event.target.value)}
        data-testid="input-sp-correct-profit"
      />
      <label className="block text-sm font-medium" htmlFor="sp-correct-profit-reason">
        {t("sp.reasonDeveloperAuditOnly")}
      </label>
      <Input
        id="sp-correct-profit-reason"
        value={correctionReason}
        maxLength={500}
        onChange={(event) => setCorrectionReason(event.target.value)}
        data-testid="input-sp-profit-correction-reason"
      />
      <p className="text-xs text-muted-foreground">{t("sp.anyDifferencePostsTo")}</p>
      {developerCorrection?.correction && (
        <div className="text-xs text-muted-foreground" data-testid="sp-profit-correction-audit">
          {tNode("sp.previousCorrection", {
            reason: developerCorrection.correction.reason,
            actorName: developerCorrection.correction.actorName || t("sp.developer"),
          })}
        </div>
      )}
    </div>
  );
}

export default function SpReports() {
  const { t, tNode } = useModuleTranslation(spCatalog);
  const {
    accounts,
    completeMonth,
    correctedProfit,
    correctionReason,
    developerCorrection,
    editProfitOpen,
    endDate,
    exportCashAccountId,
    exportFrom,
    exportLocationId,
    exportTo,
    exporting,
    exportingV2,
    handleExportSalesForm,
    handleExportSalesFormV2,
    isDeveloper,
    locations,
    profit,
    profitLoading,
    recordChanges,
    saveProfitCorrection,
    selectedCompany,
    selectedMonth,
    setCorrectedProfit,
    setCorrectionReason,
    setEditProfitOpen,
    setEndDate,
    setExportCashAccountId,
    setExportFrom,
    setExportLocationId,
    setExportTo,
    setStartDate,
    setTab,
    splits,
    splitsLoading,
    startDate,
    tab,
  } = useSpReportsState();
  const form = useForm();

  return (
    <div className="space-y-4">
      <QuietPageHeader title={t("sp.reports")} subtitle={t("sp.profitLossAndSales")} />

      <SpReportsTabsSection
        accounts={accounts}
        completeMonth={completeMonth}
        developerCorrection={developerCorrection}
        endDate={endDate}
        exportCashAccountId={exportCashAccountId}
        exportFrom={exportFrom}
        exportLocationId={exportLocationId}
        exportTo={exportTo}
        exporting={exporting}
        exportingV2={exportingV2}
        handleExportSalesForm={handleExportSalesForm}
        handleExportSalesFormV2={handleExportSalesFormV2}
        isDeveloper={isDeveloper}
        locations={locations}
        profit={profit}
        profitLoading={profitLoading}
        recordChanges={recordChanges}
        selectedCompany={selectedCompany}
        setCorrectedProfit={setCorrectedProfit}
        setCorrectionReason={setCorrectionReason}
        setEditProfitOpen={setEditProfitOpen}
        setEndDate={setEndDate}
        setExportCashAccountId={setExportCashAccountId}
        setExportFrom={setExportFrom}
        setExportLocationId={setExportLocationId}
        setExportTo={setExportTo}
        setStartDate={setStartDate}
        setTab={setTab}
        splits={splits}
        splitsLoading={splitsLoading}
        startDate={startDate}
        tab={tab}
      />
      {isDeveloper &&
        completeMonth &&
        developerCorrection &&
        !developerCorrection.finalized &&
        recordChanges.allowed && (
          <FormDialog
            open={editProfitOpen}
            onOpenChange={setEditProfitOpen}
            form={form}
            confirmDiscard={false}
            onSubmit={() => saveProfitCorrection.mutate()}
            pending={saveProfitCorrection.isPending}
            submit={{
              disabled: correctionReason.trim().length < 5 || !/^-?[0-9]+(?:[.][0-9]{1,2})?$/.test(correctedProfit),
              label: t("sp.confirmProfitCorrection"),
              pendingLabel: t("sp.saving"),
              testId: "button-sp-save-correct-profit",
            }}
            title={tNode("sp.correctNetProfit", { selectedMonth })}
            description={t("sp.onlyDevelopersCanSet")}
            contentTestId="dialog-sp-developer-profit-correction"
            cancel={{ label: uiLabel("cancel") }}
          >
            <ProfitCorrectionFields
              correctedProfit={correctedProfit}
              setCorrectedProfit={setCorrectedProfit}
              correctionReason={correctionReason}
              setCorrectionReason={setCorrectionReason}
              developerCorrection={developerCorrection}
            />
          </FormDialog>
        )}
    </div>
  );
}
