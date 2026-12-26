import { ErrorText } from "@/components/error-help/ErrorText";
import { Banknote } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { ProductionBonusCategoryRatesPanel } from "./ProductionBonusCategoryRatesPanel";
import { ProductionBonusWeeklyMethodPanel } from "./ProductionBonusWeeklyMethodPanel";
import { ProductionBonusManualPaymentPanel } from "./ProductionBonusManualPaymentPanel";
import { ProductionBonusWeeklyPreviewPanel } from "./ProductionBonusWeeklyPreviewPanel";
import { ProductionTargetWeeklyBonusPaymentsPanel } from "./ProductionTargetWeeklyBonusPaymentsPanel";
import { useProductionBonusCheckoutPanelState } from "./useProductionBonusCheckoutPanelState";
import {
  ProductionBonusCheckoutPanelSection,
  ProductionBonusCheckoutFilters,
  ProductionBonusCheckoutPeriodControls,
  ProductionBonusCheckoutModeToggle,
} from "./ProductionBonusCheckoutPanelSection";
import { ProductionBonusCheckoutPanelDialogSection } from "./ProductionBonusCheckoutPanelDialogSection";
import { ProductionBonusCheckoutSheet } from "./ProductionBonusCheckoutSheet";
import { ProductionBonusRateDialog } from "./ProductionBonusRateDialog";
import { ProductionBonusReverseDialog } from "./ProductionBonusReverseDialog";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

function NoPayableBonusesNotice({ includesWeeklyBonuses }: { includesWeeklyBonuses: boolean }) {
  const { t: mt } = useModuleTranslation(factoryProductionCatalog);
  return (
    <div
      role="status"
      className="rounded-lg border border-warning-soft-border bg-amber-500/[0.07] px-4 py-3 text-sm text-foreground"
    >
      <strong>{mt("factory-production.noPayableDailyBonuses")}</strong>{" "}
      {includesWeeklyBonuses
        ? mt("factory-production.theAmountsMarkedBonus")
        : mt("factory-production.onlyBonusesWithPositive")}
    </div>
  );
}

/** A single checkout: select workers, verify locked amounts, then approve and post. */
export function ProductionBonusCheckoutPanel(props: { initialDate: string }) {
  const { t: mt, tNode: mtNode } = useModuleTranslation(factoryProductionCatalog);
  const {
    accountId,
    activeSelection,
    allSelected,
    canUse,
    cashAccounts,
    chosen,
    confirmPay,
    editingRate,
    error,
    from,
    groups,
    includesWeeklyBonuses,
    isLoading,
    manualAmounts,
    manualMode,
    manualSelected,
    manuallyPaidIds,
    method,
    newRate,
    offers,
    pay,
    payableGroups,
    paymentDate,
    payments,
    projectedWeeklyWorkers,
    recordChanges,
    reverse,
    reverseMutation,
    saveRate,
    search,
    selectableGroups,
    selectedGroups,
    setAccountId,
    setConfirmPay,
    setEditingRate,
    setFrom,
    setManualAmounts,
    setManualMode,
    setManualSelected,
    setMethod,
    setNewRate,
    setPaymentDate,
    setReverse,
    setReverseReason,
    setSearch,
    setSelected,
    setShowAll,
    setTo,
    showAll,
    t,
    to,
    tooMany,
    total,
    validRange,
    visibleGroups,
  } = useProductionBonusCheckoutPanelState(props);

  if (!canUse) return null;
  const renderNoPayableNotice = () =>
    !manualMode &&
    !isLoading &&
    groups.length > 0 &&
    payableGroups.length === 0 && <NoPayableBonusesNotice includesWeeklyBonuses={includesWeeklyBonuses} />;
  return (
    <Card data-testid="production-bonus-checkout" className="overflow-hidden border-border/70 shadow-xs">
      <CardContent className="space-y-5 p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Banknote className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-lg font-semibold">{t("payWorkers")}</h2>
            <p className="text-sm text-muted-foreground">{t("payIntro")}</p>
          </div>
        </div>

        <ProductionBonusCheckoutPeriodControls
          from={from}
          method={method}
          setFrom={setFrom}
          setManualAmounts={setManualAmounts}
          setManualSelected={setManualSelected}
          setMethod={setMethod}
          setSelected={setSelected}
          setTo={setTo}
          t={t}
          to={to}
        />

        {!validRange && (
          <ErrorText role="alert" className="text-sm text-destructive">
            {t("invalidRange")}
          </ErrorText>
        )}
        {error && (
          <ErrorText role="alert" className="text-sm text-destructive">
            {(error as Error).message}
          </ErrorText>
        )}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {manualMode ? (
            <span className="text-sm font-medium">
              {mtNode("factory-production.availableForManualPayment", {
                value: groups.length - manuallyPaidIds.length,
              })}
            </span>
          ) : (
            <span className="text-sm font-medium">
              {payableGroups.length} {t("ready")}
            </span>
          )}
          <span className="text-sm text-muted-foreground">
            {groups.length} {t("totalWorkers")}
          </span>
          {includesWeeklyBonuses && (
            <span className="rounded-full border border-indigo-500/25 bg-indigo-500/10 px-3 py-1 text-xs font-medium text-indigo-700 dark:text-indigo-300">
              {mtNode("factory-production.weeklyBonusesProjected", {
                projectedWeeklyWorkers,
                value: manualMode
                  ? mt("factory-production.enterASeparateManual")
                  : mt("factory-production.selectAfterWeeklyApproval"),
              })}
            </span>
          )}
        </div>

        <ProductionBonusCheckoutModeToggle
          manualMode={manualMode}
          setManualMode={setManualMode}
          setShowAll={setShowAll}
        />
        <ProductionBonusCheckoutFilters
          allSelected={allSelected}
          manualMode={manualMode}
          search={search}
          selectableGroups={selectableGroups}
          setManualSelected={setManualSelected}
          setSearch={setSearch}
          setSelected={setSelected}
          setShowAll={setShowAll}
          showAll={showAll}
          t={t}
        />
        {renderNoPayableNotice()}
        <ProductionBonusCheckoutSheet
          from={from}
          to={to}
          visibleGroups={visibleGroups}
          isLoading={isLoading}
          activeSelection={activeSelection}
          manualMode={manualMode}
          manualAmounts={manualAmounts}
          manuallyPaidIds={manuallyPaidIds}
          setManualAmounts={setManualAmounts}
          setManualSelected={setManualSelected}
          setSelected={setSelected}
          recordChanges={recordChanges}
          offers={offers}
          payments={payments}
          method={method}
          setEditingRate={setEditingRate}
          setNewRate={setNewRate}
          t={t}
          setReverse={setReverse}
          setReverseReason={setReverseReason}
        />

        {manualMode && (
          <ProductionBonusManualPaymentPanel
            rosterDate={to}
            workers={groups}
            selected={manualSelected}
            amounts={manualAmounts}
            onReset={() => {
              setManualSelected([]);
              setManualAmounts({});
            }}
          />
        )}
        {includesWeeklyBonuses && (
          <details
            className="hidden overflow-hidden rounded-xl border border-indigo-500/25 bg-card"
            data-testid="production-bonus-weekly-pay-section"
          >
            <summary className="cursor-pointer bg-indigo-500/[0.07] px-4 py-3 text-sm font-semibold text-foreground">
              {mt("factory-production.weeklyBonusReviewPay")}
            </summary>
            <div className="space-y-4 border-t border-indigo-500/20 p-3 sm:p-4">
              <p className="text-sm text-muted-foreground">{mt("factory-production.weeklyBonusesShownIn")}</p>
              <ProductionBonusWeeklyMethodPanel initialDate={to} />
              <ProductionBonusWeeklyPreviewPanel initialDate={to} />
              <ProductionTargetWeeklyBonusPaymentsPanel initialDate={to} />
            </div>
          </details>
        )}
        {!manualMode && (
          <ProductionBonusCheckoutPanelSection
            accountId={accountId}
            cashAccounts={cashAccounts}
            chosen={chosen}
            pay={pay}
            paymentDate={paymentDate}
            recordChanges={recordChanges}
            selectedGroups={selectedGroups}
            setAccountId={setAccountId}
            setConfirmPay={setConfirmPay}
            setPaymentDate={setPaymentDate}
            t={t}
            tooMany={tooMany}
            total={total}
            validRange={validRange}
          />
        )}
        {!manualMode && tooMany && (
          <ErrorText role="alert" className="text-sm text-destructive">
            {t("max100")}
          </ErrorText>
        )}

        <details className="hidden rounded-lg border border-border/70">
          <summary className="cursor-pointer px-4 py-3 text-sm font-medium">{t("settings")}</summary>
          <div className="space-y-3 border-t p-3">
            <p className="text-xs text-muted-foreground">{t("settingsHint")}</p>
            <ProductionBonusCategoryRatesPanel initialDate={from} />
            {!includesWeeklyBonuses && (
              <details className="rounded-lg border">
                <summary className="cursor-pointer px-3 py-2 text-xs">{t("legacy")}</summary>
                <ProductionBonusWeeklyMethodPanel initialDate={to} />
              </details>
            )}
          </div>
        </details>
      </CardContent>

      <ProductionBonusCheckoutPanelDialogSection
        accountId={accountId}
        cashAccounts={cashAccounts}
        chosen={chosen}
        confirmPay={confirmPay}
        pay={pay}
        paymentDate={paymentDate}
        setAccountId={setAccountId}
        setConfirmPay={setConfirmPay}
        setPaymentDate={setPaymentDate}
        t={t}
        tooMany={tooMany}
        total={total}
      />
      <ProductionBonusRateDialog
        editingRate={editingRate}
        setEditingRate={setEditingRate}
        t={t}
        newRate={newRate}
        saveRate={saveRate}
      />
      <ProductionBonusReverseDialog reverse={reverse} setReverse={setReverse} t={t} reverseMutation={reverseMutation} />
    </Card>
  );
}
