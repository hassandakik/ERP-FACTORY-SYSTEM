// Extracted from ./DetailsCustomNetPositionView.tsx
import { useCallback, useMemo } from "react";
import type { FactoryNetPositionData } from "../detailsTypes";
import type { useCustomNetPositionViewPart1 } from "./useCustomNetPositionViewPart1";

export function useCustomNetPositionViewPart2(
  {
    payrollData,
    hiddenKeys,
    setHiddenKeys,
    storageKey,
  }: Pick<
    ReturnType<typeof useCustomNetPositionViewPart1>,
    "payrollData" | "hiddenKeys" | "setHiddenKeys" | "storageKey"
  >,
  data: {
    data: FactoryNetPositionData;
    formatAmount: (n: number) => string;
    asOf: string;
    onFxClick?: (side: "gain" | "loss") => void;
  }["data"],
  asOf: {
    data: FactoryNetPositionData;
    formatAmount: (n: number) => string;
    asOf: string;
    onFxClick?: (side: "gain" | "loss") => void;
  }["asOf"]
) {
  const payrollRow = data.onUs.accounts.find((a) => a.code === "EMPLOYEE_PAYROLL_PAYABLE");
  const payrollMatchesReport =
    !!payrollData &&
    payrollData.asOf === asOf &&
    payrollData.companyId === data.companyId &&
    Math.round((payrollData.employees ?? []).reduce((sum, employee) => sum + employee.balance, 0) * 100) ===
      Math.round((payrollRow?.value ?? 0) * 100);
  // Preserve an existing saved hide choice for the aggregate payable.
  // When hidden, keep the aggregate row hidden rather than exposing new
  // visible employee rows as soon as the breakdown finishes loading.
  const splitPayroll = payrollMatchesReport && !hiddenKeys.has("onUs:Payroll Payable");
  // Never drop the aggregate while the breakdown is loading or inconsistent.
  const payrollEmployees = useMemo(
    () => (splitPayroll ? (payrollData?.employees ?? []) : []),
    [splitPayroll, payrollData?.employees]
  );

  const toggleKey = useCallback(
    (key: string) => {
      setHiddenKeys((prev) => {
        const next = new Set(prev);
        if (next.has(key)) next.delete(key);
        else next.add(key);
        try {
          localStorage.setItem(storageKey, JSON.stringify([...next]));
        } catch {
          // Storage is unavailable in private mode and can throw on quota; the value is a convenience, not state we need.
        }
        return next;
      });
    },
    [storageKey, setHiddenKeys]
  );
  return { payrollRow, payrollMatchesReport, splitPayroll, payrollEmployees, toggleKey };
}
