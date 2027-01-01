import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Separator } from "@/components/ui/separator";
import { Button } from "@/components/ui/button";
import { Package, Percent, Save } from "lucide-react";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { BonusDialogBalesTab } from "./BonusDialogBalesTab";
import { BonusDialogTabsContent, type BonusDialogProps } from "./BonusDialogTabsContent";
export type { BonusDialogProps } from "./BonusDialogTabsContent";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextareaField, FormTextField } from "@/components/form-dialog/FormDialogFields";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog } from "@/i18n/catalog/payroll";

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
  form,
  saving,
  saveBonusToPending,
  submitSmartBonus,
  locations,
  allCompanyLocations,
}: BonusDialogProps) {
  const { t } = useModuleTranslation(payrollCatalog);
  const { formatAmount } = useCurrencyContext();
  const balesAmount = balesRows.reduce((s, r) => s + parseFloat(r.qty || "0") * parseFloat(r.rate || "0"), 0);
  const nothingToGive =
    bonusTab === "sales" ? !bonusSalesPreview || parseFloat(bonusSalesCustomPct || "0") <= 0 : balesAmount <= 0;
  const giveNowLabel = () => {
    if (bonusTab === "bales") return t("payroll.giveNowAmount", { amount: formatAmount(balesAmount) });
    if (!bonusSalesPreview) return t("payroll.giveNow");
    const sales = parseFloat(bonusSalesPreview.totalSalesAmount || "0");
    return t("payroll.giveNowAmount", {
      amount: formatAmount((sales * parseFloat(bonusSalesCustomPct || "0")) / 100),
    });
  };

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      contentClassName="max-w-lg"
      contentTestId="dialog-bonus"
      form={form}
      resetValues={() => form.getValues()}
      title={t("payroll.calculateBonus")}
      description={
        <>
          {selectedEmployee?.firstName} {selectedEmployee?.lastName}
        </>
      }
      onSubmit={() => submitSmartBonus()}
      otherErrors="caller"
      submitKey="none"
      pending={saving}
      submit={{
        disabled: nothingToGive,
        label: giveNowLabel(),
        pendingLabel: t("payroll.processing"),
        testId: "button-submit-bonus",
      }}
      cancel={{ label: t("payroll.cancel"), testId: "button-cancel-bonus" }}
      extraActions={
        <Button
          type="button"
          variant="outline"
          onClick={saveBonusToPending}
          disabled={nothingToGive || saving}
          data-testid="button-save-bonus-to-bulk"
        >
          <Save className="h-4 w-4 me-2" />
          {t("payroll.saveBulk")}
        </Button>
      }
    >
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

      <FormTextField
        control={form.control}
        name="bonusDate"
        label={t("payroll.date")}
        inputProps={{ type: "date" }}
        testId="input-bonus-date"
      />
      <FormTextareaField
        control={form.control}
        name="bonusNotes"
        label={t("payroll.notesOptional")}
        textareaProps={{ placeholder: t("payroll.reasonBonus") }}
        testId="input-bonus-notes"
      />
    </FormDialog>
  );
}
