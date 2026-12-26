import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Package, Percent, Save } from "lucide-react";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { BonusDialogBalesTab } from "./BonusDialogBalesTab";
import { BonusDialogTabsContent, type BonusDialogProps } from "./BonusDialogTabsContent";
export type { BonusDialogProps } from "./BonusDialogTabsContent";
import { LabelledInput } from "@/components/ui/labelled-input";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog } from "@/i18n/catalog/payroll";

/** Reason written on the bonus. */
function BonusNotesField({ bonusNotes, setBonusNotes }: { bonusNotes: string; setBonusNotes: (v: string) => void }) {
  const { t } = useModuleTranslation(payrollCatalog);
  return (
    <div className="space-y-1">
      <Label>{t("payroll.notesOptional")}</Label>
      <Textarea
        placeholder={t("payroll.reasonBonus")}
        value={bonusNotes}
        onChange={(e) => setBonusNotes(e.target.value)}
        aria-label={t("payroll.notesOptional")}
        data-testid="input-bonus-notes"
      />
    </div>
  );
}

export function BonusDialog({
  open,
  onOpenChange,
  selectedEmployee,
  bonusTab,
  setBonusTab,
  bonusSalesPreview,
  setBonusSalesPreview,
  bonusSalesCustomPct,
  setBonusSalesCustomPct,
  bonusSalesLocationId,
  setBonusSalesLocationId,
  bonusSalesPeriod,
  setBonusSalesPeriod,
  bonusSalesStart,
  setBonusSalesStart,
  bonusSalesEnd,
  setBonusSalesEnd,
  bonusSalesLoading,
  fetchSalesPreview,
  balesRows,
  setBalesRows,
  balesPeriod,
  setBalesPeriod,
  balesStart,
  setBalesStart,
  balesEnd,
  setBalesEnd,
  fetchBalesQty,
  bonusDate,
  setBonusDate,
  bonusNotes,
  setBonusNotes,
  saveBonusToPending,
  submitSmartBonus,
  locations,
  allCompanyLocations,
}: BonusDialogProps) {
  const { t } = useModuleTranslation(payrollCatalog);
  const { formatAmount } = useCurrencyContext();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-testid="dialog-bonus" className="max-w-lg">
        <CalculateBonusDialogHeader selectedEmployee={selectedEmployee} />

        <Tabs
          value={bonusTab}
          onValueChange={(v) => {
            setBonusTab(v as "sales" | "bales");
            setBonusSalesPreview(null);
          }}
        >
          <TabsList className="w-full" aria-label={t("payroll.bonusCalculation")}>
            <TabsTrigger value="sales" data-testid="tab-sales-bonus">
              <Percent className="h-4 w-4 me-1" />
              {t("payroll.sales")}
            </TabsTrigger>
            <TabsTrigger value="bales" data-testid="tab-bales-bonus">
              <Package className="h-4 w-4 me-1" />
              {t("payroll.balesUnits")}
            </TabsTrigger>
          </TabsList>

          {/* ── Sales % Tab ── */}
          <BonusDialogTabsContent
            allCompanyLocations={allCompanyLocations}
            bonusSalesCustomPct={bonusSalesCustomPct}
            bonusSalesEnd={bonusSalesEnd}
            bonusSalesLoading={bonusSalesLoading}
            bonusSalesLocationId={bonusSalesLocationId}
            bonusSalesPeriod={bonusSalesPeriod}
            bonusSalesPreview={bonusSalesPreview}
            bonusSalesStart={bonusSalesStart}
            fetchSalesPreview={fetchSalesPreview}
            formatAmount={formatAmount}
            locations={locations}
            selectedEmployee={selectedEmployee}
            setBonusSalesCustomPct={setBonusSalesCustomPct}
            setBonusSalesEnd={setBonusSalesEnd}
            setBonusSalesLocationId={setBonusSalesLocationId}
            setBonusSalesPeriod={setBonusSalesPeriod}
            setBonusSalesPreview={setBonusSalesPreview}
            setBonusSalesStart={setBonusSalesStart}
          />

          {/* ── Bales / Units Tab ── */}
          <BonusDialogBalesTab
            formatAmount={formatAmount}
            balesPeriod={balesPeriod}
            setBalesPeriod={setBalesPeriod}
            balesStart={balesStart}
            setBalesStart={setBalesStart}
            balesEnd={balesEnd}
            setBalesEnd={setBalesEnd}
            balesRows={balesRows}
            setBalesRows={setBalesRows}
            locations={locations}
            allCompanyLocations={allCompanyLocations}
            fetchBalesQty={fetchBalesQty}
            selectedEmployee={selectedEmployee}
          />
        </Tabs>

        <Separator />

        <div className="space-y-3">
          <LabelledInput
            label={t("payroll.date")}
            wrapperClassName="space-y-1"
            type="date"
            value={bonusDate}
            onChange={(e) => setBonusDate(e.target.value)}
            data-testid="input-bonus-date"
          />
          <BonusNotesField bonusNotes={bonusNotes} setBonusNotes={setBonusNotes} />
        </div>

        <div className="flex justify-end gap-2 flex-wrap">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} data-testid="button-cancel-bonus">
            {t("payroll.cancel")}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={saveBonusToPending}
            disabled={
              bonusTab === "sales"
                ? !bonusSalesPreview || parseFloat(bonusSalesCustomPct || "0") <= 0
                : balesRows.reduce((s, r) => s + parseFloat(r.qty || "0") * parseFloat(r.rate || "0"), 0) <= 0
            }
            data-testid="button-save-bonus-to-bulk"
          >
            <Save className="h-4 w-4 me-2" />
            {t("payroll.saveBulk")}
          </Button>
          <Button
            type="button"
            onClick={submitSmartBonus}
            disabled={
              bonusTab === "sales"
                ? !bonusSalesPreview || parseFloat(bonusSalesCustomPct || "0") <= 0
                : balesRows.reduce((s, r) => s + parseFloat(r.qty || "0") * parseFloat(r.rate || "0"), 0) <= 0
            }
            data-testid="button-submit-bonus"
          >
            {bonusTab === "sales" && bonusSalesPreview
              ? t("payroll.giveNowAmount", {
                  amount: formatAmount(
                    (parseFloat(bonusSalesPreview.totalSalesAmount || "0") * parseFloat(bonusSalesCustomPct || "0")) /
                      100
                  ),
                })
              : bonusTab === "bales"
                ? t("payroll.giveNowAmount", {
                    amount: formatAmount(
                      balesRows.reduce((s, r) => s + parseFloat(r.qty || "0") * parseFloat(r.rate || "0"), 0)
                    ),
                  })
                : t("payroll.giveNow")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function CalculateBonusDialogHeader({ selectedEmployee }: { selectedEmployee: BonusDialogProps["selectedEmployee"] }) {
  const { t } = useModuleTranslation(payrollCatalog);
  return (
    <DialogHeader>
      <DialogTitle>{t("payroll.calculateBonus")}</DialogTitle>
      <DialogDescription>
        {selectedEmployee?.firstName} {selectedEmployee?.lastName}
      </DialogDescription>
    </DialogHeader>
  );
}
