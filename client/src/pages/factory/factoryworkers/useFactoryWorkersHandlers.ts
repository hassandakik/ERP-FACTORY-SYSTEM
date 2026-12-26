// Extracted from ./useFactoryWorkersModel.tsx
import { normalizeSearchText } from "@shared/searchNormalization";
import { useMemo } from "react";
import { queryClient } from "@/lib/queryClient";
import { factoryApiRequest } from "@/lib/factoryApi";
import type { FactoryWorker } from "@shared/schema";
import { useFactoryWorkersRosterModel } from "./useFactoryWorkersRosterModel";
import { getErrorMessage } from "./factoryWorkerErrors";

import { toIsoLocalDate } from "@/lib/format/dates";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog } from "@/i18n/catalog/factory-staff";
function parseCodeNumber(code: string | null | undefined): number {
  if (!code) return Infinity;
  const m = code.match(/(\d+)$/);
  return m ? parseInt(m[1], 10) : Infinity;
}

export function useFactoryWorkersHandlers() {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  const r = useFactoryWorkersRosterModel();

  const handleSubmit = () => {
    if (!r.formData.fullName.trim()) {
      r.toast({ title: t("factory-staff.fullNameIsRequired"), variant: "destructive" });
      return;
    }
    if (r.editingWorker) r.updateMutation.mutate({ id: r.editingWorker.id, data: r.formData });
    else r.createMutation.mutate(r.formData);
  };

  const updateField = (field: string, value: string | number) => r.setFormData((prev) => ({ ...prev, [field]: value }));

  const openEndContract = (w: FactoryWorker) => {
    r.setEndContractWorker(w);
    r.setEndStep(1);
    r.setEndResult(null);
    r.setEndCashAccountId("");
    const today = toIsoLocalDate(new Date());
    const firstOfMonth = today.slice(0, 7) + "-01";
    r.setEndStart(w.contractStartDate || w.dateJoined || firstOfMonth);
    r.setEndEnd(today);
  };

  const handleCalculate = async () => {
    if (!r.endContractWorker || !r.endStart || !r.endEnd) return;
    if (!navigator.onLine) {
      r.toast({
        title: t("factory-staff.notAvailableOffline"),
        description: t("factory-staff.settleAndEndRequires"),
        variant: "destructive",
      });
      return;
    }
    r.setEndCalculating(true);
    try {
      const res = await factoryApiRequest("POST", `/api/factory/workers/${r.endContractWorker.id}/settle-and-end`, {
        startDate: r.endStart,
        endDate: r.endEnd,
        dryRun: true,
      });
      const data = await res.json();
      r.setEndResult(data);
      r.setEndStep(2);
    } catch (err: unknown) {
      r.toast({ title: t("factory-staff.previewFailed"), description: getErrorMessage(err), variant: "destructive" });
    } finally {
      r.setEndCalculating(false);
    }
  };

  const handleEndContract = async (payNow: boolean) => {
    if (!r.endContractWorker || !r.recordChanges.allowed) return;
    if (!navigator.onLine) {
      r.toast({
        title: t("factory-staff.notAvailableOffline"),
        description: t("factory-staff.settleAndEndRequires"),
        variant: "destructive",
      });
      return;
    }
    r.setEndSubmitting(true);
    try {
      const res = await factoryApiRequest("POST", `/api/factory/workers/${r.endContractWorker.id}/settle-and-end`, {
        startDate: r.endStart,
        endDate: r.endEnd,
        payNow,
        cashAccountId: payNow ? r.endCashAccountId : undefined,
      });
      const data = await res.json();
      void queryClient.invalidateQueries({ queryKey: [API.factory.workers.path] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/worker-categories"] });
      r.toast({
        title: t("factory-staff.contractEnded"),
        description: payNow
          ? t("factory-staff.paid3", { balance: String(data.balance) })
          : t("factory-staff.balanceRecordedAsPending"),
      });
      r.setEndContractWorker(null);
    } catch (err: unknown) {
      r.toast({
        title: t("factory-staff.settlementFailed"),
        description: getErrorMessage(err),
        variant: "destructive",
      });
    } finally {
      r.setEndSubmitting(false);
    }
  };

  // Unique option lists derived from the full worker roster
  const uniquePositions = useMemo(
    () => [...new Set((r.workers ?? []).map((w) => w.position).filter(Boolean))].sort() as string[],
    [r.workers]
  );
  const uniqueLocations = useMemo(
    () => [...new Set((r.workers ?? []).map((w) => w.city || w.country).filter(Boolean))].sort() as string[],
    [r.workers]
  );
  const uniqueNationalities = useMemo(
    () => [...new Set((r.workers ?? []).map((w) => w.nationality).filter(Boolean))].sort() as string[],
    [r.workers]
  );
  const uniqueSalaryTypes = useMemo(
    () => [...new Set((r.workers ?? []).map((w) => w.salaryType).filter(Boolean))].sort() as string[],
    [r.workers]
  );

  const activeFilterCount = [
    r.positionFilter !== "all",
    r.locationFilter !== "all",
    r.nationalityFilter !== "all",
    r.salaryTypeFilter !== "all",
    r.salaryRangeFilter !== "all",
    r.transportFilter !== "all",
    r.advanceFilter !== "all",
  ].filter(Boolean).length;

  const clearAllFilters = createClearAllFilters({ r });

  const orderedWorkers = useMemo(
    () => [...(r.workers ?? [])].sort((a, b) => parseCodeNumber(a.employeeCode) - parseCodeNumber(b.employeeCode)),
    [r.workers]
  );
  const needle = normalizeSearchText(r.searchQuery);
  const searching = !!needle;
  const searchIndex = useMemo(() => {
    if (!searching) return null;
    return new Map(
      orderedWorkers.map((w) => [
        w.id,
        [
          w.fullName,
          w.employeeCode,
          w.position,
          w.department,
          w.phone1,
          w.city,
          w.country,
          w.salaryType,
          w.nationality,
        ].map(normalizeSearchText),
      ])
    );
  }, [orderedWorkers, searching]);
  const filteredWorkers = useMemo(() => {
    return orderedWorkers.filter((w) => {
      if (r.statusFilter === "Active" && !w.active) return false;
      if (r.statusFilter === "Inactive" && w.active) return false;
      if (needle && !searchIndex?.get(w.id)?.some((value) => value.includes(needle))) return false;
      if (!matchesWorkerDetails(w, r.positionFilter, r.locationFilter, r.nationalityFilter, r.salaryTypeFilter))
        return false;
      if (!matchesSalaryRange(w, r.salaryRangeFilter)) return false;
      return (
        matchesAllowance(r.transportFilter, w.transportAllowance) &&
        matchesAllowance(r.advanceFilter, w.pendingAdvanceBalance)
      );
    });
  }, [
    orderedWorkers,
    searchIndex,
    needle,
    r.statusFilter,
    r.positionFilter,
    r.locationFilter,
    r.nationalityFilter,
    r.salaryTypeFilter,
    r.salaryRangeFilter,
    r.transportFilter,
    r.advanceFilter,
  ]);
  return {
    r,
    handleSubmit,
    updateField,
    openEndContract,
    handleCalculate,
    handleEndContract,
    uniquePositions,
    uniqueLocations,
    uniqueNationalities,
    uniqueSalaryTypes,
    activeFilterCount,
    clearAllFilters,
    filteredWorkers,
  };
}

type Roster = ReturnType<typeof useFactoryWorkersRosterModel>;
type RosterWorker = NonNullable<Roster["workers"]>[number];

function matchesWorkerDetails(
  w: RosterWorker,
  positionFilter: string,
  locationFilter: string,
  nationalityFilter: string,
  salaryTypeFilter: string
) {
  if (positionFilter !== "all" && w.position !== positionFilter) return false;
  if (locationFilter !== "all") {
    const loc = workerLocation(w);
    if (loc !== locationFilter) return false;
  }
  if (nationalityFilter !== "all" && w.nationality !== nationalityFilter) return false;
  if (salaryTypeFilter !== "all" && w.salaryType !== salaryTypeFilter) return false;
  return true;
}

function matchesSalaryRange(w: RosterWorker, salaryRangeFilter: string) {
  if (salaryRangeFilter !== "all") {
    const salary = parseFloat(w.baseSalary || "0");
    if (salaryRangeFilter === "5000+") {
      // "$5,000 and above" — inclusive lower bound
      if (salary < 5000) return false;
    } else {
      // Half-open interval [lo, hi): "Under $500" means salary < 500
      const [lo, hi] = salaryRangeFilter.split("-").map(Number);
      if (salary < lo || salary >= hi) return false;
    }
  }
  return true;
}

function matchesAllowance(filter: string, amount: string | null | undefined) {
  if (filter === "has") return parseFloat(amount || "0") > 0;
  if (filter === "none") return !(parseFloat(amount || "0") > 0);
  return true;
}

function workerLocation(w: RosterWorker) {
  return w.city || w.country || "";
}

function createClearAllFilters({ r }: { r: ReturnType<typeof useFactoryWorkersRosterModel> }) {
  return () => {
    r.setPositionFilter("all");
    r.setLocationFilter("all");
    r.setNationalityFilter("all");
    r.setSalaryTypeFilter("all");
    r.setSalaryRangeFilter("all");
    r.setTransportFilter("all");
    r.setAdvanceFilter("all");
  };
}
