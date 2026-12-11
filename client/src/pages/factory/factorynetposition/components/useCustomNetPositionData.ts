// Extracted from ./DetailsCustomNetPositionView.tsx
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { getQueryFn } from "@/lib/queryClient";
import type { FactoryNetPositionData } from "../detailsTypes";
import { type PayrollEmployee } from "./CustomNetPositionPayrollBreakdown";

/**
 * The Details page's Custom Net Position View: hide rows for an adjusted
 * subtotal (stored per company) and split Payroll Payable into employees
 * when the dated breakdown reconciles to the parent row.
 */
const STORAGE_KEY = "netpos_details_custom_view_hidden";

const payrollEndpoint = "/api/factory/net-position/payroll-breakdown";
const readPayroll = getQueryFn<{ employees: PayrollEmployee[]; asOf: string; companyId?: number }>({ on401: "throw" });

export function useCustomNetPositionData(data: FactoryNetPositionData, asOf: string) {
  const storageKey = `${STORAGE_KEY}:${data.companyId ?? "no-company"}`;
  const [hiddenKeys, setHiddenKeys] = useState<Set<string>>(() => {
    try {
      // Fall back once to the pre-company key so existing choices survive.
      const saved = localStorage.getItem(storageKey) ?? localStorage.getItem(STORAGE_KEY);
      return saved ? new Set(JSON.parse(saved)) : new Set();
    } catch {
      return new Set();
    }
  });

  const showPayroll =
    data.onUs.accounts.some((a) => a.code === "EMPLOYEE_PAYROLL_PAYABLE") && !hiddenKeys.has("onUs:Payroll Payable");
  const { data: payrollData, isError: isPayrollError } = useQuery({
    queryKey: companyQueryKey(payrollEndpoint, data.companyId, asOf),
    enabled: data.companyId != null && showPayroll,
    queryFn: (context) =>
      readPayroll({ ...context, queryKey: [`${payrollEndpoint}?${new URLSearchParams({ asOf })}`] }),
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });
  return { storageKey, hiddenKeys, setHiddenKeys, payrollData, isPayrollError };
}
