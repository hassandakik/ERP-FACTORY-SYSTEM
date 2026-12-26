import { useCallback, useMemo } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Plus, Minus, Eye, EyeOff, ExternalLink } from "lucide-react";
import { accountsWithVisibilityKeys } from "../accountVisibility";
import type { FactoryNetPositionData } from "../detailsTypes";
import { CustomNetPositionHeader } from "./CustomNetPositionHeader";
import { CustomNetPositionPayrollBreakdown } from "./CustomNetPositionPayrollBreakdown";
import { useCustomNetPositionData } from "./useCustomNetPositionData";
import { useCustomNetPositionPayrollSplit } from "./useCustomNetPositionPayrollSplit";
import { FactoryFxDisplayAmount } from "./FactoryFxDisplayAmount";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryBooksCatalog } from "@/i18n/catalog/factory-books";

export function CustomNetPositionView({
  data,
  formatAmount,
  asOf,
  onFxClick,
}: {
  data: FactoryNetPositionData;
  formatAmount: (n: number) => string;
  asOf: string;
  onFxClick?: (side: "gain" | "loss") => void;
}) {
  const { t } = useModuleTranslation(factoryBooksCatalog);
  const visibility = useCustomNetPositionData(data, asOf);
  const { storageKey, hiddenKeys, setHiddenKeys, payrollData, isPayrollError } = visibility;
  const { payrollRow, payrollMatchesReport, splitPayroll, payrollEmployees, toggleKey } =
    useCustomNetPositionPayrollSplit(visibility, data, asOf);

  const showAll = useCallback(() => {
    setHiddenKeys(new Set());
    try {
      // An empty list, not a missing one: without it the older shared choice would hide the rows again.
      localStorage.setItem(storageKey, "[]");
    } catch {
      // Storage is unavailable in private mode and can throw on quota; the value is a convenience, not state we need.
    }
  }, [storageKey, setHiddenKeys]);

  const forUsAccounts = useMemo(
    () => accountsWithVisibilityKeys("forUs", data.forUs.accounts ?? []),
    [data.forUs.accounts]
  );

  // Exclude the aggregated "Payroll Payable" row — rendered as individual employee rows instead
  const onUsAccounts = useMemo(
    () =>
      accountsWithVisibilityKeys(
        "onUs",
        (data.onUs.accounts ?? []).filter((a) => !(splitPayroll && a.code === "EMPLOYEE_PAYROLL_PAYABLE"))
      ),
    [data.onUs.accounts, splitPayroll]
  );

  const visibleForUs = useMemo(() => forUsAccounts.filter((a) => !hiddenKeys.has(a.key)), [forUsAccounts, hiddenKeys]);
  const visibleOnUs = useMemo(() => onUsAccounts.filter((a) => !hiddenKeys.has(a.key)), [onUsAccounts, hiddenKeys]);
  const visiblePayrollTotal = useMemo(
    () => payrollEmployees.filter((e) => !hiddenKeys.has(`payroll:${e.id}`)).reduce((s, e) => s + e.balance, 0),
    [payrollEmployees, hiddenKeys]
  );

  // Count only hidden keys that match a row on screen for this date.
  const shownKeys = useMemo(
    () =>
      new Set([
        ...forUsAccounts.map((a) => a.key),
        ...onUsAccounts.map((a) => a.key),
        ...payrollEmployees.map((e) => `payroll:${e.id}`),
      ]),
    [forUsAccounts, onUsAccounts, payrollEmployees]
  );
  const hiddenShownCount = [...shownKeys].filter((key) => hiddenKeys.has(key)).length;
  const hideAll = useCallback(() => {
    setHiddenKeys((previous) => {
      // Keep the aggregate payable hidden even if the employee breakdown loads later.
      const next = new Set([...previous, ...shownKeys, ...(payrollRow ? ["onUs:Payroll Payable"] : [])]);
      try {
        localStorage.setItem(storageKey, JSON.stringify([...next]));
      } catch {
        // The selection still works for the current session.
      }
      return next;
    });
  }, [shownKeys, payrollRow, storageKey, setHiddenKeys]);

  const visibleForUsTotal = visibleForUs.reduce((s, a) => s + a.value, 0);
  const visibleOnUsTotal = visibleOnUs.reduce((s, a) => s + a.value, 0) + visiblePayrollTotal;
  const customNet = visibleForUsTotal - visibleOnUsTotal;
  const isPositive = customNet >= 0;

  return (
    <Card data-testid="card-custom-net-position">
      <CustomNetPositionHeader
        hiddenShownCount={hiddenShownCount}
        showAll={showAll}
        hideAll={hideAll}
        totalShownCount={shownKeys.size}
        isPositive={isPositive}
        formatAmount={formatAmount}
        customNet={customNet}
      />
      <CardContent className="pt-0">
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {/* What We Have */}
          <div className="space-y-1">
            <AssetsHeading />
            {forUsAccounts.map((a) => {
              const key = a.key;
              const hidden = hiddenKeys.has(key);
              return (
                // The History and ledger links sit beside the toggle, not inside it: a button may not
                // contain other controls.
                <div
                  key={key}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-md text-sm hover-elevate transition-opacity ${hidden ? "opacity-40" : ""}`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <button
                      type="button"
                      onClick={() => toggleKey(key)}
                      data-testid={`button-toggle-${key}`}
                      className="flex min-w-0 items-center gap-2 text-start"
                    >
                      {hidden ? (
                        <EyeOff className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                      ) : (
                        <Eye className="h-3.5 w-3.5 text-success-soft-foreground shrink-0" />
                      )}
                      <span className={hidden ? "text-muted-foreground line-through" : "text-foreground"}>
                        {a.name}
                      </span>
                    </button>
                    {(a.code === "FX_UNREALIZED_GAIN" || a.code === "FX_UNREALIZED_LOSS") && onFxClick && (
                      <button
                        type="button"
                        className="text-primary hover:underline text-xs font-medium inline-flex items-center gap-1"
                        onClick={() => onFxClick(a.code === "FX_UNREALIZED_GAIN" ? "gain" : "loss")}
                      >
                        {t("factory-books.history")} <ExternalLink className="h-3 w-3" />
                      </button>
                    )}
                    {a.id && (
                      <button
                        type="button"
                        onClick={() => window.open(`/factory/ledger-monthly/${a.id}`, "_blank")}
                        aria-label={t("factory-books.openLedgerInA", { name: String(a.name) })}
                        className="text-muted-foreground hover:text-foreground shrink-0"
                        data-testid={`link-ledger-forus-${a.id}`}
                      >
                        <ExternalLink className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                  <FactoryFxDisplayAmount
                    rows={[a]}
                    book={a.value}
                    formatAmount={formatAmount}
                    className={`shrink-0 whitespace-nowrap font-mono tabular-nums ${hidden ? "text-muted-foreground" : "text-success-soft-foreground"}`}
                  />
                </div>
              );
            })}
            <VisibleSubtotalSection formatAmount={formatAmount} visibleForUsTotal={visibleForUsTotal} />
          </div>

          {/* What We Owe */}
          <div className="space-y-1">
            <LiabilitiesHeading />

            {payrollRow && !payrollMatchesReport && (isPayrollError || !!payrollData) && (
              <p role="status" className="text-xs text-warning-soft-foreground px-3 py-1">
                {t("factory-books.employeeBreakdownUnavailableOr")}
              </p>
            )}
            {/* Regular onUs account rows */}
            {onUsAccounts.map((a) => {
              const key = a.key;
              const hidden = hiddenKeys.has(key);
              return (
                // The History and ledger links sit beside the toggle, not inside it: a button may not
                // contain other controls.
                <div
                  key={key}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-md text-sm hover-elevate transition-opacity ${hidden ? "opacity-40" : ""}`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <button
                      type="button"
                      onClick={() => toggleKey(key)}
                      data-testid={`button-toggle-${key}`}
                      className="flex min-w-0 items-center gap-2 text-start"
                    >
                      {hidden ? (
                        <EyeOff className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                      ) : (
                        <Eye className="h-3.5 w-3.5 text-destructive-soft-foreground shrink-0" />
                      )}
                      <span className={hidden ? "text-muted-foreground line-through" : "text-foreground"}>
                        {a.name}
                      </span>
                    </button>
                    {(a.code === "FX_UNREALIZED_GAIN" || a.code === "FX_UNREALIZED_LOSS") && onFxClick && (
                      <button
                        type="button"
                        className="text-primary hover:underline text-xs font-medium inline-flex items-center gap-1"
                        onClick={() => onFxClick(a.code === "FX_UNREALIZED_GAIN" ? "gain" : "loss")}
                      >
                        {t("factory-books.history")} <ExternalLink className="h-3 w-3" />
                      </button>
                    )}
                    {a.id && (
                      <button
                        type="button"
                        onClick={() => window.open(`/factory/ledger-monthly/${a.id}`, "_blank")}
                        aria-label={t("factory-books.openLedgerInA", { name: String(a.name) })}
                        className="text-muted-foreground hover:text-foreground shrink-0"
                        data-testid={`link-ledger-onus-${a.id}`}
                      >
                        <ExternalLink className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                  <FactoryFxDisplayAmount
                    rows={[a]}
                    book={a.value}
                    formatAmount={formatAmount}
                    className={`shrink-0 whitespace-nowrap font-mono tabular-nums ${hidden ? "text-muted-foreground" : "text-destructive-soft-foreground"}`}
                  />
                </div>
              );
            })}

            {/* Payroll Payable — broken into per-employee rows */}
            {payrollEmployees.length > 0 && (
              <CustomNetPositionPayrollBreakdown
                payrollEmployees={payrollEmployees}
                hiddenKeys={hiddenKeys}
                toggleKey={toggleKey}
                formatAmount={formatAmount}
              />
            )}

            <div className="flex justify-between items-center px-3 py-2 rounded-md bg-destructive-soft mt-1">
              <span className="text-xs font-semibold text-destructive-soft-foreground">
                {t("factory-books.visibleSubtotal")}
              </span>
              <span className="shrink-0 whitespace-nowrap font-mono font-bold text-destructive-soft-foreground">
                {formatAmount(visibleOnUsTotal)}
              </span>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function AssetsHeading() {
  const { t } = useModuleTranslation(factoryBooksCatalog);
  return (
    <div className="flex items-center gap-1.5 mb-2">
      <Plus className="h-3.5 w-3.5 text-success-soft-foreground shrink-0" />
      <span className="text-xs font-semibold text-success-soft-foreground uppercase tracking-wide">
        {t("factory-books.whatWeHave")}
      </span>
    </div>
  );
}

function LiabilitiesHeading() {
  const { t } = useModuleTranslation(factoryBooksCatalog);
  return (
    <div className="flex items-center gap-1.5 mb-2">
      <Minus className="h-3.5 w-3.5 text-destructive-soft-foreground shrink-0" />
      <span className="text-xs font-semibold text-destructive-soft-foreground uppercase tracking-wide">
        {t("factory-books.whatWeOwe")}
      </span>
    </div>
  );
}

function VisibleSubtotalSection({
  formatAmount,
  visibleForUsTotal,
}: {
  formatAmount: (n: number) => string;
  visibleForUsTotal: number;
}) {
  const { t } = useModuleTranslation(factoryBooksCatalog);
  return (
    <div className="flex justify-between items-center px-3 py-2 rounded-md bg-success-soft mt-1">
      <span className="text-xs font-semibold text-success-soft-foreground">{t("factory-books.visibleSubtotal")}</span>
      <span className="shrink-0 whitespace-nowrap font-mono font-bold text-success-soft-foreground">
        {formatAmount(visibleForUsTotal)}
      </span>
    </div>
  );
}
