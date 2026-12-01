// Extracted from ./useFactoryWorkersRosterModel.ts
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useState, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { useToast } from "@/hooks/use-toast";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import type { FactoryMyAccess } from "@shared/apiTypes";
import type { FactoryWorker, FactoryWorkerCategory } from "@shared/schema";
import type { CashAccount } from "./types";
import { emptyForm } from "./utils";
import type { FactoryWorkerSettings, FactoryWorkerRecord } from "./useFactoryWorkersModel";

export function useFactoryWorkersRosterState() {
  const { selectedCompany } = useCompany();
  const { data: settings } = useQuery<FactoryWorkerSettings>({
    queryKey: companyQueryKey("/api/factory/settings", selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
    queryFn: async () => {
      const r = await fetch("/api/factory/settings");
      return r.ok ? r.json() : {};
    },
    staleTime: 60000,
  });

  const { data: myAccess } = useQuery<FactoryMyAccess>({
    queryKey: companyQueryKey("/api/factory/my-access", selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
    staleTime: 5 * 60000,
  });
  const hiddenTabs =
    myAccess?.companyId === selectedCompany?.id && myAccess?.hasFactoryAccess === true
      ? myAccess.hiddenCostFields
      : ["hide_tab_workers_list", "hide_tab_workers_categories"];
  const showWorkersList = !hiddenTabs.includes("hide_tab_workers_list");

  const showCategories =
    settings?.workersTabCategoriesEnabled !== false && !hiddenTabs.includes("hide_tab_workers_categories");
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const recordChanges = useExistingRecordChangeAccess();

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("Active");

  // ── Column filters ──────────────────────────────────────────────────────
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [positionFilter, setPositionFilter] = useState("all");
  const [locationFilter, setLocationFilter] = useState("all");
  const [nationalityFilter, setNationalityFilter] = useState("all");
  const [salaryTypeFilter, setSalaryTypeFilter] = useState("all");
  const [salaryRangeFilter, setSalaryRangeFilter] = useState("all"); // all | 0-500 | 500-1000 | 1000-2000 | 2000-5000 | 5000+
  const [transportFilter, setTransportFilter] = useState("all"); // all | has | none
  const [advanceFilter, setAdvanceFilter] = useState("all"); // all | has | none

  const [createOpen, setCreateOpen] = useState(false);
  const [editingWorker, setEditingWorker] = useState<FactoryWorkerRecord | null>(null);
  const [formData, setFormData] = useState({ ...emptyForm });
  const [importLoading, setImportLoading] = useState(false);
  const [nationalityOpen, setNationalityOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [endContractWorker, setEndContractWorker] = useState<FactoryWorker | null>(null);
  const [endStep, setEndStep] = useState<1 | 2>(1);
  const [endStart, setEndStart] = useState("");
  const [endEnd, setEndEnd] = useState(new Date().toLocaleDateString("en-CA"));
  const [endCalculating, setEndCalculating] = useState(false);
  const [endResult, setEndResult] = useState<{
    earned: string;
    paid: string;
    advances: string;
    balance: string;
  } | null>(null);
  const [endCashAccountId, setEndCashAccountId] = useState("");
  const [endSubmitting, setEndSubmitting] = useState(false);

  const { data: cashAccounts } = useQuery<CashAccount[]>({
    queryKey: companyQueryKey("/api/factory/cash-accounts", selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
    queryFn: async () => {
      const res = await fetch("/api/factory/cash-accounts", { credentials: "include" });
      return res.json();
    },
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });

  const { data: workers, isLoading } = useQuery<FactoryWorkerRecord[]>({
    queryKey: companyQueryKey("/api/factory/workers", selectedCompany?.id, "full"),
    enabled: Boolean(selectedCompany?.id),
    queryFn: async () => {
      const res = await fetch("/api/factory/workers?profile=full", { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch workers");
      return res.json();
    },
  });

  const { data: docCounts = {} } = useQuery<Record<number, number>>({
    queryKey: companyQueryKey("/api/factory/workers/document-counts", selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
    queryFn: async () => {
      const res = await fetch("/api/factory/workers/document-counts", { credentials: "include" });
      if (!res.ok) return {};
      return res.json();
    },
    staleTime: 15000,
  });

  const { data: savedNationalities = [] } = useQuery<string[]>({
    queryKey: companyQueryKey("/api/factory/workers/nationalities", selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
    queryFn: async () => {
      const res = await fetch("/api/factory/workers/nationalities", { credentials: "include" });
      if (!res.ok) return [];
      return res.json();
    },
    staleTime: 30000,
  });

  // ── Amount due till today (shared payroll calculation) ─────
  const { data: amountDue = {} } = useQuery<
    Record<
      number,
      {
        periodStart: string;
        periodEnd: string;
        base: number;
        transport: number;
        absenceDays: number;
        presentDays: number;
        attendanceRecorded: boolean;
        pendingDeductions: number;
        advanceDeducted: number;
        net: number;
        lastPaidThrough: string | null;
      }
    >
  >({
    queryKey: companyQueryKey("/api/factory/workers/amount-due", selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
    queryFn: async () => {
      const res = await fetch("/api/factory/workers/amount-due", { credentials: "include" });
      if (!res.ok) return {};
      return res.json();
    },
    staleTime: 15000,
    refetchOnWindowFocus: true,
  });

  // ── Categories ─────────────────────────────────────────────────────────────
  const [categoryDialogOpen, setCategoryDialogOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<FactoryWorkerCategory | null>(null);
  const [catName, setCatName] = useState("");
  const [catWorkerIds, setCatWorkerIds] = useState<number[]>([]);

  const { data: categories = [] } = useQuery<FactoryWorkerCategory[]>({
    queryKey: companyQueryKey("/api/factory/worker-categories", selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
    queryFn: async () => {
      const res = await fetch("/api/factory/worker-categories", { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch worker categories");
      const data = await res.json();
      return Array.isArray(data) ? data : [];
    },
  });
  return {
    showWorkersList,
    showCategories,
    setLocation,
    toast,
    recordChanges,
    searchQuery,
    setSearchQuery,
    statusFilter,
    setStatusFilter,
    filtersOpen,
    setFiltersOpen,
    positionFilter,
    setPositionFilter,
    locationFilter,
    setLocationFilter,
    nationalityFilter,
    setNationalityFilter,
    salaryTypeFilter,
    setSalaryTypeFilter,
    salaryRangeFilter,
    setSalaryRangeFilter,
    transportFilter,
    setTransportFilter,
    advanceFilter,
    setAdvanceFilter,
    createOpen,
    setCreateOpen,
    editingWorker,
    setEditingWorker,
    formData,
    setFormData,
    importLoading,
    setImportLoading,
    nationalityOpen,
    setNationalityOpen,
    fileInputRef,
    endContractWorker,
    setEndContractWorker,
    endStep,
    setEndStep,
    endStart,
    setEndStart,
    endEnd,
    setEndEnd,
    endCalculating,
    setEndCalculating,
    endResult,
    setEndResult,
    endCashAccountId,
    setEndCashAccountId,
    endSubmitting,
    setEndSubmitting,
    cashAccounts,
    workers,
    isLoading,
    docCounts,
    savedNationalities,
    amountDue,
    categoryDialogOpen,
    setCategoryDialogOpen,
    editingCategory,
    setEditingCategory,
    catName,
    setCatName,
    catWorkerIds,
    setCatWorkerIds,
    categories,
  };
}
