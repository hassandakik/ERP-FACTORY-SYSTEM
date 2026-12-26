import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
import { ViewUsd } from "@/components/ViewUsd";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useSpReportsState } from "./useSpReportsState";
import { SpReportsTabsSection } from "./SpReportsTabsSection";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { spCatalog } from "@/i18n/catalog/sp";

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

  return (
    <div className="space-y-4 max-w-4xl">
      <PageHeader title={t("sp.reports")} subtitle={t("sp.profitLossAndSales")} />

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
          <Dialog open={editProfitOpen} onOpenChange={setEditProfitOpen}>
            <DialogContent data-testid="dialog-sp-developer-profit-correction">
              <DialogHeader>
                <DialogTitle>{tNode("sp.correctNetProfit", { selectedMonth })}</DialogTitle>
                <DialogDescription>{t("sp.onlyDevelopersCanSet")}</DialogDescription>
              </DialogHeader>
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
              <ProfitCorrectionFooter
                {...{
                  setEditProfitOpen,
                  saveProfitCorrection,
                  correctionReason,
                  correctedProfit,
                }}
              />
            </DialogContent>
          </Dialog>
        )}
    </div>
  );
}

function ProfitCorrectionFooter({
  setEditProfitOpen,
  saveProfitCorrection,
  correctionReason,
  correctedProfit,
}: Pick<
  ReturnType<typeof useSpReportsState>,
  "setEditProfitOpen" | "saveProfitCorrection" | "correctionReason" | "correctedProfit"
>) {
  const { t } = useModuleTranslation(spCatalog);
  return (
    <DialogFooter>
      <Button variant="outline" onClick={() => setEditProfitOpen(false)}>
        {uiLabel("cancel")}
      </Button>
      <Button
        disabled={
          saveProfitCorrection.isPending ||
          correctionReason.trim().length < 5 ||
          !/^-?[0-9]+(?:[.][0-9]{1,2})?$/.test(correctedProfit)
        }
        onClick={() => saveProfitCorrection.mutate()}
        data-testid="button-sp-save-correct-profit"
      >
        {saveProfitCorrection.isPending ? t("sp.saving") : t("sp.confirmProfitCorrection")}
      </Button>
    </DialogFooter>
  );
}
