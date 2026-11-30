import { useCallback, useMemo } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Plus, Minus, Eye, EyeOff, ExternalLink } from "lucide-react";
import type { AccountItem, FactoryNetPositionData } from "../detailsTypes";
import { CustomNetPositionHeader } from "./CustomNetPositionHeader";
import { CustomNetPositionPayrollBreakdown } from "./CustomNetPositionPayrollBreakdown";
import { useCustomNetPositionData } from "./useCustomNetPositionData";
import { useCustomNetPositionPayrollSplit } from "./useCustomNetPositionPayrollSplit";
import { FactoryFxDisplayAmount } from "./FactoryFxDisplayAmount";

/** Reuse name-based saved hide keys except where duplicate names need distinct controls. */
function rowVisibilityKey(side: "forUs" | "onUs", account: AccountItem, index: number, rows: AccountItem[]) {
  return rows.filter((row) => row.name === account.name).length > 1
    ? `${side}:${account.id != null ? `ledger:${account.id}` : `${account.code}:${account.name}:${index}`}`
    : `${side}:${account.name}`;
}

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
  const customNetPositionData = useCustomNetPositionData(data, asOf);
  const { storageKey, hiddenKeys, setHiddenKeys, payrollData, isPayrollError } = customNetPositionData;

  const customNetPositionPayrollSplit = useCustomNetPositionPayrollSplit(
    { payrollData, hiddenKeys, setHiddenKeys, storageKey },
    data,
    asOf
  );
  const { payrollRow, payrollMatchesReport, splitPayroll, payrollEmployees, toggleKey } = customNetPositionPayrollSplit;

  const showAll = useCallback(() => {
    setHiddenKeys(new Set());
    try {
      localStorage.removeItem(storageKey);
    } catch {
      // Storage is unavailable in private mode and can throw on quota; the value is a convenience, not state we need.
    }
  }, [storageKey, setHiddenKeys]);

  const forUsAccounts = useMemo(
    () => (data.forUs.accounts || []).map((a) => ({ ...a, side: "forUs" as const })),
    [data]
  );

  // Exclude the aggregated "Payroll Payable" row — rendered as individual employee rows instead
  const onUsAccounts = useMemo(
    () =>
      (data.onUs.accounts || [])
        .filter((a) => !(splitPayroll && a.code === "EMPLOYEE_PAYROLL_PAYABLE"))
        .map((a) => ({ ...a, side: "onUs" as const })),
    [data, splitPayroll]
  );

  const visibleForUs = useMemo(
    () => forUsAccounts.filter((a, index) => !hiddenKeys.has(rowVisibilityKey("forUs", a, index, forUsAccounts))),
    [forUsAccounts, hiddenKeys]
  );
  const visibleOnUs = useMemo(
    () => onUsAccounts.filter((a, index) => !hiddenKeys.has(rowVisibilityKey("onUs", a, index, onUsAccounts))),
    [onUsAccounts, hiddenKeys]
  );
  const visiblePayrollTotal = useMemo(
    () => payrollEmployees.filter((e) => !hiddenKeys.has(`payroll:${e.id}`)).reduce((s, e) => s + e.balance, 0),
    [payrollEmployees, hiddenKeys]
  );

  // Count only hidden keys that match a row on screen for this date.
  const hiddenShownCount = useMemo(() => {
    const keys = new Set([
      ...forUsAccounts.map((a, index) => rowVisibilityKey("forUs", a, index, forUsAccounts)),
      ...onUsAccounts.map((a, index) => rowVisibilityKey("onUs", a, index, onUsAccounts)),
      ...payrollEmployees.map((e) => `payroll:${e.id}`),
    ]);
    return [...hiddenKeys].filter((key) => keys.has(key)).length;
  }, [forUsAccounts, onUsAccounts, payrollEmployees, hiddenKeys]);

  const visibleForUsTotal = visibleForUs.reduce((s, a) => s + a.value, 0);
  const visibleOnUsTotal = visibleOnUs.reduce((s, a) => s + a.value, 0) + visiblePayrollTotal;
  const customNet = visibleForUsTotal - visibleOnUsTotal;
  const isPositive = customNet >= 0;

  return (
    <Card data-testid="card-custom-net-position">
      <CustomNetPositionHeader
        hiddenShownCount={hiddenShownCount}
        showAll={showAll}
        isPositive={isPositive}
        formatAmount={formatAmount}
        customNet={customNet}
      />
      <CardContent className="pt-0">
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {/* What We Have */}
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 mb-2">
              <Plus className="h-3.5 w-3.5 text-green-600 shrink-0" />
              <span className="text-xs font-semibold text-green-600 uppercase tracking-wide">What We Have</span>
            </div>
            {forUsAccounts.map((a, index) => {
              const key = rowVisibilityKey("forUs", a, index, forUsAccounts);
              const hidden = hiddenKeys.has(key);
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => toggleKey(key)}
                  data-testid={`button-toggle-${key}`}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-md text-sm hover-elevate transition-opacity ${hidden ? "opacity-40" : ""}`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {hidden ? (
                      <EyeOff className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                    ) : (
                      <Eye className="h-3.5 w-3.5 text-green-500 shrink-0" />
                    )}
                    <span className={hidden ? "text-muted-foreground line-through" : "text-foreground"}>{a.name}</span>
                    {(a.code === "FX_UNREALIZED_GAIN" || a.code === "FX_UNREALIZED_LOSS") && onFxClick && (
                      <span
                        role="link"
                        tabIndex={0}
                        className="text-primary hover:underline text-xs font-medium inline-flex items-center gap-1"
                        onClick={(e) => {
                          e.stopPropagation();
                          onFxClick(a.code === "FX_UNREALIZED_GAIN" ? "gain" : "loss");
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            e.stopPropagation();
                            onFxClick(a.code === "FX_UNREALIZED_GAIN" ? "gain" : "loss");
                          }
                        }}
                      >
                        History <ExternalLink className="h-3 w-3" />
                      </span>
                    )}
                    {a.id && (
                      <span
                        onClick={(e) => {
                          e.stopPropagation();
                          window.open(`/factory/ledger-monthly/${a.id}`, "_blank");
                        }}
                        className="text-muted-foreground hover:text-foreground shrink-0"
                        data-testid={`link-ledger-forus-${a.id}`}
                      >
                        <ExternalLink className="h-3 w-3" />
                      </span>
                    )}
                  </div>
                  <FactoryFxDisplayAmount
                    rows={[a]}
                    book={a.value}
                    formatAmount={formatAmount}
                    className={`shrink-0 whitespace-nowrap font-mono tabular-nums ${hidden ? "text-muted-foreground" : "text-green-600"}`}
                  />
                </button>
              );
            })}
            <div className="flex justify-between items-center px-3 py-2 rounded-md bg-green-50 dark:bg-green-950/30 mt-1">
              <span className="text-xs font-semibold text-green-700 dark:text-green-300">Visible subtotal</span>
              <span className="shrink-0 whitespace-nowrap font-mono font-bold text-green-600">
                {formatAmount(visibleForUsTotal)}
              </span>
            </div>
          </div>

          {/* What We Owe */}
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 mb-2">
              <Minus className="h-3.5 w-3.5 text-red-600 shrink-0" />
              <span className="text-xs font-semibold text-red-600 uppercase tracking-wide">What We Owe</span>
            </div>

            {payrollRow && !payrollMatchesReport && (isPayrollError || !!payrollData) && (
              <p role="status" className="text-xs text-amber-700 dark:text-amber-300 px-3 py-1">
                Employee breakdown unavailable or inconsistent for this date; Payroll Payable is shown as one reconciled
                account.
              </p>
            )}
            {/* Regular onUs account rows */}
            {onUsAccounts.map((a, index) => {
              const key = rowVisibilityKey("onUs", a, index, onUsAccounts);
              const hidden = hiddenKeys.has(key);
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => toggleKey(key)}
                  data-testid={`button-toggle-${key}`}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-md text-sm hover-elevate transition-opacity ${hidden ? "opacity-40" : ""}`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {hidden ? (
                      <EyeOff className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                    ) : (
                      <Eye className="h-3.5 w-3.5 text-red-500 shrink-0" />
                    )}
                    <span className={hidden ? "text-muted-foreground line-through" : "text-foreground"}>{a.name}</span>
                    {(a.code === "FX_UNREALIZED_GAIN" || a.code === "FX_UNREALIZED_LOSS") && onFxClick && (
                      <span
                        role="link"
                        tabIndex={0}
                        className="text-primary hover:underline text-xs font-medium inline-flex items-center gap-1"
                        onClick={(e) => {
                          e.stopPropagation();
                          onFxClick(a.code === "FX_UNREALIZED_GAIN" ? "gain" : "loss");
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            e.stopPropagation();
                            onFxClick(a.code === "FX_UNREALIZED_GAIN" ? "gain" : "loss");
                          }
                        }}
                      >
                        History <ExternalLink className="h-3 w-3" />
                      </span>
                    )}
                    {a.id && (
                      <span
                        onClick={(e) => {
                          e.stopPropagation();
                          window.open(`/factory/ledger-monthly/${a.id}`, "_blank");
                        }}
                        className="text-muted-foreground hover:text-foreground shrink-0"
                        data-testid={`link-ledger-onus-${a.id}`}
                      >
                        <ExternalLink className="h-3 w-3" />
                      </span>
                    )}
                  </div>
                  <FactoryFxDisplayAmount
                    rows={[a]}
                    book={a.value}
                    formatAmount={formatAmount}
                    className={`shrink-0 whitespace-nowrap font-mono tabular-nums ${hidden ? "text-muted-foreground" : "text-red-600"}`}
                  />
                </button>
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

            <div className="flex justify-between items-center px-3 py-2 rounded-md bg-red-50 dark:bg-red-950/30 mt-1">
              <span className="text-xs font-semibold text-red-700 dark:text-red-300">Visible subtotal</span>
              <span className="shrink-0 whitespace-nowrap font-mono font-bold text-red-600">
                {formatAmount(visibleOnUsTotal)}
              </span>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
