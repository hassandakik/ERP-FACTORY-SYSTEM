// Extracted from ./DetailsCustomNetPositionView.tsx
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { companyQueryKey } from "@/lib/companyQueryScope";
import type { FactoryNetPositionData } from "../detailsTypes";
import { type PayrollEmployee } from "./CustomNetPositionViewSection2";

/**
 * The Details page's Custom Net Position View: hide rows for an adjusted
 * subtotal (stored per company) and split Payroll Payable into employees
 * when the dated breakdown reconciles to the parent row.
 */
const STORAGE_KEY = "netpos_details_custom_view_hidden";

export function useCustomNetPositionViewPart1(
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

  // Fetch per-employee payroll breakdown
  const { data: payrollData, isError: isPayrollError } = useQuery<{
    employees: PayrollEmployee[];
    asOf: string;
    companyId?: number;
  }>({
    queryKey: companyQueryKey("/api/factory/net-position/payroll-breakdown", data.companyId, asOf),
    enabled: data.companyId != null,
    queryFn: async () => {
      const res = await fetch(`/api/factory/net-position/payroll-breakdown?asOf=${asOf}`, { credentials: "include" });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    staleTime: 30_000,
  });
  return { storageKey, hiddenKeys, setHiddenKeys, payrollData, isPayrollError };
}
