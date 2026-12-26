import { useQuery } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import type { CashAccount, Unit } from "@/pages/properties/property-rental/types";
import { API } from "@/lib/api/endpoints";
import { panelsText } from "@/i18n/catalog/panels";

/** Company-scoped read queries; the server remains authoritative for billing and posting. */
export function useRentalUnits(apiBase: string, companyId: number | undefined, unitType: "WAREHOUSE" | "SHOP") {
  return useQuery<Unit[]>({
    queryKey: [apiBase + "/units", { unitType, companyId }],
    queryFn: async () => {
      const res = await fetch(`${apiBase}/units?unitType=${unitType}`, { credentials: "include" });
      if (!res.ok) throw new Error(panelsText("panels.failedToLoadUnits"));
      return res.json();
    },
    enabled: !!companyId,
  });
}

export function useRentalCashAccounts(apiBase: string, companyId: number | undefined, purpose?: "rent-payment") {
  return useQuery<CashAccount[]>({
    queryKey: [apiBase + "/cash-accounts", companyId, ...(purpose ? [purpose] : [])],
    queryFn: async () => {
      const url = `${apiBase}/cash-accounts${purpose ? `?purpose=${purpose}` : ""}`;
      const res = await fetch(url, { credentials: "include" });
      if (!res.ok) throw new Error(panelsText("panels.failedToLoadCash"));
      return res.json();
    },
    enabled: !!companyId,
  });
}

/** Only rent payment forms request all account types; guarantee pickers are unchanged. */
export function useRentalPaymentAccounts(apiBase: string, fallbackAccounts: CashAccount[]) {
  const { selectedCompany } = useCompany();
  const isProperties = apiBase === API.properties.rental.path;
  const { data } = useRentalCashAccounts(apiBase, isProperties ? selectedCompany?.id : undefined, "rent-payment");
  return isProperties ? (data ?? fallbackAccounts) : fallbackAccounts;
}

export function useWarehousePaidTotals(apiBase: string, companyId: number | undefined, enabled: boolean) {
  return useQuery<Array<{ totalPaid?: number | null }>>({
    queryKey: [apiBase + "/units", { unitType: "WAREHOUSE", companyId }],
    queryFn: async () => {
      const res = await fetch(`${apiBase}/units?unitType=WAREHOUSE`, { credentials: "include" });
      if (!res.ok) throw new Error(panelsText("panels.failedToLoadWarehouse"));
      return res.json();
    },
    enabled: !!companyId && enabled,
  });
}
