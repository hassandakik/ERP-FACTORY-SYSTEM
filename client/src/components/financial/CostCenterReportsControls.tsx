import { formatFixed } from "@/lib/format";
import { BrowseRangeNavigation } from "@/components/ui/browse-date-navigation";
import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
// Extracted from ./CostCenterReports.tsx to keep that module under the source-size cap.
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MobileFilters } from "@/components/ui/mobile-filters";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { strictMoney, useCostCenterReportsState } from "./useCostCenterReportsState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { financialCatalog } from "@/i18n/catalog/financial";
export { CostCenterReportsToolbar } from "./CostCenterReportsToolbar";

type BudgetProps = Pick<
  ReturnType<typeof useCostCenterReportsState>,
  | "budgetAmount"
  | "budgetCenter"
  | "budgetEntry"
  | "budgetList"
  | "budgetMonth"
  | "budgetNotes"
  | "budgetReason"
  | "budgetSave"
  | "centers"
  | "setBudgetAmount"
  | "setBudgetCenter"
  | "setBudgetMonth"
  | "setBudgetNotes"
  | "setBudgetReason"
>;

type FilterProps = Pick<
  ReturnType<typeof useCostCenterReportsState>,
  | "accountFilter"
  | "accounts"
  | "centerFilter"
  | "centers"
  | "changeFilter"
  | "consolidated"
  | "from"
  | "isEditor"
  | "setAccountFilter"
  | "setCenterFilter"
  | "setConsolidated"
  | "setFrom"
  | "setActivityPage"
  | "setTo"
  | "setTreatment"
  | "to"
  | "treatment"
>;

export function CostCenterReportsControls({
  budgetAmount,
  budgetCenter,
  budgetEntry,
  budgetList,
  budgetMonth,
  budgetNotes,
  budgetReason,
  budgetSave,
  centers,
  setBudgetAmount,
  setBudgetCenter,
  setBudgetMonth,
  setBudgetNotes,
  setBudgetReason,
}: BudgetProps) {
  const { t, tNode } = useModuleTranslation(financialCatalog);
  return (
    <div className="border-t pt-4 space-y-3">
      <h3 className="font-semibold text-sm">{t("financial.monthlyBudgetUsd")}</h3>
      <p className="text-xs text-muted-foreground">{t("financial.budgetOneActiveCost")}</p>
      <BudgetFields
        budgetAmount={budgetAmount}
        budgetCenter={budgetCenter}
        budgetList={budgetList}
        budgetMonth={budgetMonth}
        budgetReason={budgetReason}
        centers={centers}
        setBudgetAmount={setBudgetAmount}
        setBudgetCenter={setBudgetCenter}
        setBudgetMonth={setBudgetMonth}
        setBudgetNotes={setBudgetNotes}
        setBudgetReason={setBudgetReason}
      />
      {budgetCenter && budgetEntry && (
        <p className="text-xs text-muted-foreground">
          {tNode("financial.savedBudgetForThis", { amountUsd: formatFixed(budgetEntry.amountUsd) })}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Input
          value={budgetNotes}
          placeholder={t("financial.budgetNotesOptional")}
          maxLength={1200}
          onChange={(e) => setBudgetNotes(e.target.value)}
          className="w-full sm:max-w-md"
        />
        <Button
          disabled={
            !budgetCenter || !strictMoney.test(budgetAmount) || budgetReason.trim().length < 3 || budgetSave.isPending
          }
          onClick={() => budgetSave.mutate()}
        >
          {budgetSave.isPending ? t("financial.saving") : t("financial.saveMonthlyBudget")}
        </Button>
      </div>
    </div>
  );
}

function CostCenterReportRange({
  from,
  to,
  setFrom,
  setTo,
  changeFilter,
}: Pick<ReturnType<typeof useCostCenterReportsState>, "from" | "to" | "setFrom" | "setTo" | "changeFilter">) {
  const { t } = useModuleTranslation(financialCatalog);
  return (
    <BrowseRangeNavigation
      from={from}
      to={to}
      onChange={(from, to) => {
        changeFilter(setFrom, from);
        changeFilter(setTo, to);
      }}
      scopeKey="cost-center-report"
      className="sm:col-span-2"
    >
      <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="cc-report-from">{t("financial.from")}</Label>
          <Input id="cc-report-from" type="date" value={from} onChange={(e) => changeFilter(setFrom, e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="cc-report-to">{t("financial.to")}</Label>
          <Input id="cc-report-to" type="date" value={to} onChange={(e) => changeFilter(setTo, e.target.value)} />
        </div>
      </div>
    </BrowseRangeNavigation>
  );
}

export function CostCenterReportsFilters({
  accountFilter,
  accounts,
  centerFilter,
  centers,
  changeFilter,
  consolidated,
  from,
  isEditor,
  setAccountFilter,
  setCenterFilter,
  setConsolidated,
  setFrom,
  setActivityPage,
  setTo,
  setTreatment,
  to,
  treatment,
}: FilterProps) {
  const { t } = useModuleTranslation(financialCatalog);
  return (
    <MobileFilters
      label={t("financial.costCenterReportFilters")}
      activeCount={
        [centerFilter !== "all", treatment !== "ALL", accountFilter !== "all", consolidated].filter(Boolean).length
      }
      onClear={() => {
        setCenterFilter("all");
        setTreatment("ALL");
        setAccountFilter("all");
        setConsolidated(false);
        setActivityPage(1);
      }}
      data-testid="cost-center-report-filters"
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
        <CostCenterReportRange from={from} to={to} setFrom={setFrom} setTo={setTo} changeFilter={changeFilter} />
        <CenterSelect
          centerFilter={centerFilter}
          centers={centers}
          changeFilter={changeFilter}
          consolidated={consolidated}
          setCenterFilter={setCenterFilter}
        />
        <div className="space-y-1">
          <Label htmlFor="cc-report-treatment">{t("financial.costTreatment")}</Label>
          <Select value={treatment} onValueChange={(v) => changeFilter(setTreatment, v)}>
            <SelectTrigger id="cc-report-treatment" aria-label={t("financial.costTreatment")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">{t("financial.allSeparateTotals")}</SelectItem>
              <SelectItem value="EXPENSE">{t("financial.recognizedExpenseOnly")}</SelectItem>
              <SelectItem value="INVENTORY_COST">{t("financial.capitalizedInventoryOnly")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label>{t("financial.expenseAccount")}</Label>
          <UnifiedAccountPicker
            options={[
              { value: "all", name: t("financial.allAccounts") },
              ...(accounts?.accounts || []).map((a) => ({ value: String(a.id), name: a.name })),
            ]}
            value={accountFilter}
            onChange={(v) => changeFilter(setAccountFilter, v)}
            placeholder={t("financial.allAccounts")}
            disabled={consolidated}
          />
        </div>
        {isEditor && (
          <CompanyScopeSelect
            consolidated={consolidated}
            setAccountFilter={setAccountFilter}
            setCenterFilter={setCenterFilter}
            setConsolidated={setConsolidated}
            setActivityPage={setActivityPage}
          />
        )}
      </div>
    </MobileFilters>
  );
}

function BudgetFields({
  budgetAmount,
  budgetCenter,
  budgetList,
  budgetMonth,
  budgetReason,
  centers,
  setBudgetAmount,
  setBudgetCenter,
  setBudgetMonth,
  setBudgetNotes,
  setBudgetReason,
}: Pick<
  BudgetProps,
  | "budgetAmount"
  | "budgetCenter"
  | "budgetList"
  | "budgetMonth"
  | "budgetReason"
  | "centers"
  | "setBudgetAmount"
  | "setBudgetCenter"
  | "setBudgetMonth"
  | "setBudgetNotes"
  | "setBudgetReason"
>) {
  const { t } = useModuleTranslation(financialCatalog);
  return (
    <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2">
      <div className="space-y-1">
        <Label htmlFor="cc-budget-center">{t("financial.costCenter")}</Label>
        <Select
          value={budgetCenter}
          onValueChange={(v) => {
            setBudgetCenter(v);
            const existing = budgetList?.budgets.find((x) => x.costCenterId === Number(v));
            setBudgetAmount(existing?.amountUsd || "0");
            setBudgetNotes(existing?.notes || "");
          }}
        >
          <SelectTrigger id="cc-budget-center" aria-label={t("financial.costCenter")}>
            <SelectValue placeholder={t("financial.chooseACenter")} />
          </SelectTrigger>
          <SelectContent>
            {centers
              .filter((x) => x.active)
              .map((x) => (
                <SelectItem key={x.id} value={String(x.id)}>
                  {x.code} — {x.name}
                </SelectItem>
              ))}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-1">
        <Label htmlFor="cc-budget-month">{t("financial.budgetMonth")}</Label>
        <Input
          id="cc-budget-month"
          type="month"
          value={budgetMonth}
          onChange={(e) => {
            setBudgetMonth(e.target.value);
            setBudgetAmount("0");
            setBudgetNotes("");
          }}
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor="cc-budget-value">{t("financial.budgetUsd")}</Label>
        <Input
          id="cc-budget-value"
          inputMode="decimal"
          value={budgetAmount}
          onChange={(e) => setBudgetAmount(e.target.value)}
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor="cc-budget-reason">{t("financial.reason")}</Label>
        <Input
          id="cc-budget-reason"
          value={budgetReason}
          maxLength={500}
          onChange={(e) => setBudgetReason(e.target.value)}
        />
      </div>
    </div>
  );
}

function CompanyScopeSelect({
  consolidated,
  setAccountFilter,
  setCenterFilter,
  setConsolidated,
  setActivityPage,
}: Pick<FilterProps, "consolidated" | "setAccountFilter" | "setCenterFilter" | "setConsolidated" | "setActivityPage">) {
  const { t } = useModuleTranslation(financialCatalog);
  return (
    <div className="space-y-1">
      <Label htmlFor="cc-report-scope">{t("financial.companyScope")}</Label>
      <Select
        value={consolidated ? "consolidated" : "current"}
        onValueChange={(v) => {
          setConsolidated(v === "consolidated");
          setCenterFilter("all");
          setAccountFilter("all");
          setActivityPage(1);
        }}
      >
        <SelectTrigger id="cc-report-scope" aria-label={t("financial.companyScope")}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="current">{t("financial.currentCompany")}</SelectItem>
          <SelectItem value="consolidated">{t("financial.authorizedCompaniesConsolidate")}</SelectItem>
        </SelectContent>
      </Select>
    </div>
  );
}

function CenterSelect({
  centerFilter,
  centers,
  changeFilter,
  consolidated,
  setCenterFilter,
}: Pick<FilterProps, "centerFilter" | "centers" | "changeFilter" | "consolidated" | "setCenterFilter">) {
  const { t } = useModuleTranslation(financialCatalog);
  return (
    <div className="space-y-1">
      <Label htmlFor="cc-report-center">{t("financial.costCenter")}</Label>
      <Select value={centerFilter} onValueChange={(v) => changeFilter(setCenterFilter, v)} disabled={consolidated}>
        <SelectTrigger id="cc-report-center" aria-label={t("financial.costCenter")}>
          <SelectValue placeholder={t("financial.allCenters")} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">{t("financial.allCenters2")}</SelectItem>
          {centers.map((c) => (
            <SelectItem value={String(c.id)} key={c.id}>
              {c.code} — {c.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
