import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { searchAny } from "@shared/searchNormalization";
import { isRentalDayInRange, rentalPeriodBounds } from "@/pages/properties/config/rentalReportingPresentation";
import type { PaymentRow } from "@/pages/properties/RentalPaymentsLogModel";
import type { PaymentsPeriod } from "@/pages/properties/property-rental/components/PropertiesPaymentsPremiumModel";
import { panelsText } from "@/i18n/catalog/panels";

type FilterOption = { value: string; label: string };

function unitOptionsFor(payments: readonly PaymentRow[]): FilterOption[] {
  const uniqueUnits = new Map<string, string>();
  payments.forEach((payment) => {
    if (payment.unitId != null && !uniqueUnits.has(String(payment.unitId))) {
      uniqueUnits.set(
        String(payment.unitId),
        [payment.unitNumber, payment.locationGroup].filter(Boolean).join(" — ") ||
          panelsText("panels.unit", { unitId: payment.unitId })
      );
    }
  });
  return [...uniqueUnits.entries()]
    .map(([value, label]) => ({ value, label }))
    .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
}

function tenantOptionsFor(payments: readonly PaymentRow[]): FilterOption[] {
  return [...new Set(payments.map((p) => p.tenantName).filter((name): name is string => Boolean(name)))]
    .sort((a, b) => a.localeCompare(b))
    .map((value) => ({ value, label: value }));
}

interface PaymentFilters {
  search: string;
  period: PaymentsPeriod;
  selectedUnit: string;
  selectedTenant: string;
}

function matchesPaymentSearch(p: PaymentRow, search: string) {
  if (!search.trim()) return true;
  return searchAny(
    search,
    p.tenantName,
    p.unitNumber,
    p.locationGroup,
    p.notes,
    p.sourceModule,
    String(p.voucherId ?? "")
  );
}

/** Unit, tenant and period filters apply to the Properties payments page only. */
function paymentMatcher(filters: PaymentFilters, isPropertiesPayments: boolean) {
  const bounds = rentalPeriodBounds(filters.period);
  const { selectedUnit, selectedTenant, period } = filters;
  return (p: PaymentRow) => {
    if (!matchesPaymentSearch(p, filters.search)) return false;
    if (!isPropertiesPayments) return true;
    if (selectedUnit !== "all" && String(p.unitId) !== selectedUnit) return false;
    if (selectedTenant !== "all" && p.tenantName !== selectedTenant) return false;
    return period === "all" || (bounds != null && isRentalDayInRange(p.paymentDate, bounds));
  };
}

/** Display-only filtering using the configured company business calendar.
 * No server posting dates, recorded transaction dates, or allocations change.
 */
export function useRentalPaymentsFilters(
  payments: readonly PaymentRow[],
  isPropertiesPayments: boolean,
  companyId?: number | null
) {
  const [search, setSearch] = useState("");
  const [period, setPeriod] = useState<PaymentsPeriod>("all");
  const [selectedTenantState, setSelectedTenant] = useState("all");
  const [selectedUnitState, setSelectedUnit] = useState("all");
  const previousCompanyId = useRef(companyId);
  const companyChanged = previousCompanyId.current !== companyId;

  // Reset only after a real company transition, not after every payment refetch.
  // The render-time guard prevents stale selections/search from flashing in the new company.
  useEffect(() => {
    if (previousCompanyId.current === companyId) return;
    previousCompanyId.current = companyId;
    setSearch("");
    setPeriod("all");
    setSelectedUnit("all");
    setSelectedTenant("all");
  }, [companyId]);
  const unitOptions = useMemo(() => unitOptionsFor(payments), [payments]);
  const tenantOptions = useMemo(() => tenantOptionsFor(payments), [payments]);

  const selectedUnit =
    !companyChanged && unitOptions.some((option) => option.value === selectedUnitState) ? selectedUnitState : "all";
  const selectedTenant =
    !companyChanged && tenantOptions.some((option) => option.value === selectedTenantState)
      ? selectedTenantState
      : "all";
  const effectiveSearch = companyChanged ? "" : search;
  const effectivePeriod = companyChanged ? "all" : period;

  // A removed unit/tenant must not silently re-activate if the option later returns.
  useEffect(() => {
    if (companyChanged) return;
    if (selectedUnitState !== "all" && selectedUnit === "all") setSelectedUnit("all");
    if (selectedTenantState !== "all" && selectedTenant === "all") setSelectedTenant("all");
  }, [companyChanged, selectedUnitState, selectedUnit, selectedTenantState, selectedTenant]);

  // The search box updates immediately; the (possibly long) list follows at a
  // lower priority so fast typing never waits on re-rendering it.
  const deferredSearch = useDeferredValue(effectiveSearch);
  const filtered = useMemo(() => {
    const filters = { search: deferredSearch, period: effectivePeriod, selectedUnit, selectedTenant };
    const matches = paymentMatcher(filters, isPropertiesPayments);
    return payments.filter(matches);
  }, [payments, deferredSearch, effectivePeriod, selectedUnit, selectedTenant, isPropertiesPayments]);

  const noFilters =
    !effectiveSearch.trim() && effectivePeriod === "all" && selectedUnit === "all" && selectedTenant === "all";
  return {
    search: effectiveSearch,
    setSearch,
    period: effectivePeriod,
    setPeriod,
    selectedUnit,
    setSelectedUnit,
    selectedTenant,
    setSelectedTenant,
    unitOptions,
    tenantOptions,
    filtered,
    noFilters,
  };
}
