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
function parseCodeNumber(code: string | null | undefined): number {
  if (!code) return Infinity;
  const m = code.match(/(\d+)$/);
  return m ? parseInt(m[1], 10) : Infinity;
}

export function useFactoryWorkersHandlers() {
  const r = useFactoryWorkersRosterModel();

  const handleSubmit = () => {
    if (!r.formData.fullName.trim()) {
      r.toast({ title: "Full name is required", variant: "destructive" });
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
        title: "Not available offline",
        description: "Settle-and-end requires a connection",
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
      if (!res.ok) throw new Error(data.message || "Calculation failed");
      r.setEndResult(data);
      r.setEndStep(2);
    } catch (err: unknown) {
      r.toast({ title: "Preview failed", description: getErrorMessage(err), variant: "destructive" });
    } finally {
      r.setEndCalculating(false);
    }
  };

  const handleEndContract = async (payNow: boolean) => {
    if (!r.endContractWorker || !r.recordChanges.allowed) return;
    if (!navigator.onLine) {
      r.toast({
        title: "Not available offline",
        description: "Settle-and-end requires a connection",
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
      if (!res.ok) throw new Error(data.message || "Failed to end contract");
      void queryClient.invalidateQueries({ queryKey: [API.factory.workers.path] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/worker-categories"] });
      r.toast({
        title: "Contract ended",
        description: payNow ? `Paid ${data.balance}` : "Balance recorded as pending",
      });
      r.setEndContractWorker(null);
    } catch (err: unknown) {
      r.toast({ title: "Settlement failed", description: getErrorMessage(err), variant: "destructive" });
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

  const clearAllFilters = () => {
    r.setPositionFilter("all");
    r.setLocationFilter("all");
    r.setNationalityFilter("all");
    r.setSalaryTypeFilter("all");
    r.setSalaryRangeFilter("all");
    r.setTransportFilter("all");
    r.setAdvanceFilter("all");
  };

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
      // ── Column filters ─────────────────────────────────────────────
      if (r.positionFilter !== "all" && w.position !== r.positionFilter) return false;
      if (r.locationFilter !== "all") {
        const loc = w.city || w.country || "";
        if (loc !== r.locationFilter) return false;
      }
      if (r.nationalityFilter !== "all" && w.nationality !== r.nationalityFilter) return false;
      if (r.salaryTypeFilter !== "all" && w.salaryType !== r.salaryTypeFilter) return false;

      if (r.salaryRangeFilter !== "all") {
        const salary = parseFloat(w.baseSalary || "0");
        if (r.salaryRangeFilter === "5000+") {
          // "$5,000 and above" — inclusive lower bound
          if (salary < 5000) return false;
        } else {
          // Half-open interval [lo, hi): "Under $500" means salary < 500
          const [lo, hi] = r.salaryRangeFilter.split("-").map(Number);
          if (salary < lo || salary >= hi) return false;
        }
      }

      if (r.transportFilter === "has" && !(parseFloat(w.transportAllowance || "0") > 0)) return false;
      if (r.transportFilter === "none" && parseFloat(w.transportAllowance || "0") > 0) return false;

      if (r.advanceFilter === "has" && !(parseFloat(w.pendingAdvanceBalance || "0") > 0)) return false;
      if (r.advanceFilter === "none" && parseFloat(w.pendingAdvanceBalance || "0") > 0) return false;

      return true;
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
