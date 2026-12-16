// Extracted from ./useFactoryStockAllocationV5DataModel.ts
import type { ClientErrorLike } from "@/lib/clientError";
import { useState, useMemo, useRef } from "react";
import { useLocation, useSearch } from "wouter";
import { useMutation } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useCompany } from "@/contexts/CompanyContext";
import { useDebounce } from "@/hooks/use-debounce";

export function useFactoryStockAllocationV5State() {
  const { toast } = useToast();
  const { selectedCompany } = useCompany();
  const [, navigate] = useLocation();
  const searchString = useSearch();
  const focusProformaId = useMemo(() => {
    const p = new URLSearchParams(searchString).get("proformaId");
    return p ? parseInt(p) : null;
  }, [searchString]);

  const openEditOnLoad = useMemo(() => {
    return new URLSearchParams(searchString).get("openEdit") === "true";
  }, [searchString]);

  const firstMatchRef = useRef<HTMLTableRowElement | null>(null);
  // Track the focused proforma we already auto-scrolled to. The focus query
  // parameter can stay in the URL while the user is working on this page, so
  // re-renders must not keep pulling the scroll position back to that row.
  const autoScrolledProformaIdRef = useRef<number | null>(null);

  const [createDrawerOpen, setCreateDrawerOpen] = useState(false);
  const [expandedRows, setExpandedRows] = useState<Set<string>>(new Set());
  const [hideZero, setHideZero] = useState(false);
  const [showNegativeOnly, setShowNegativeOnly] = useState(false);
  const [showGarbageWipers, setShowGarbageWipers] = useState(false);
  const [refreshFlash, setRefreshFlash] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<string[]>([]);
  // Debounced value sent to the server — prevents one request per keystroke.
  const debouncedSearch = useDebounce(searchQuery, 300);

  /* ── Export dialog state ─────────────────────────────────────────────────── */
  const [exportDialogOpen, setExportDialogOpen] = useState(false);
  const [exportIncludePositive, setExportIncludePositive] = useState(true);
  const [exportIncludeNegative, setExportIncludeNegative] = useState(true);
  const [exportIncludeZero, setExportIncludeZero] = useState(false);

  /* ── Add-Containers dialog state ────────────────────────────────────────── */
  const [addCtDialog, setAddCtDialog] = useState<{
    proformaId: number;
    proformaName: string;
    existingCount: number;
  } | null>(null);
  const [ctCount, setCtCount] = useState(1);
  const [ctNames, setCtNames] = useState<string[]>([]);

  function openAddContainers(proformaId: number, proformaName: string, existingCount: number) {
    setAddCtDialog({ proformaId, proformaName, existingCount });
    setCtCount(1);
    setCtNames([`Container ${existingCount + 1}`]);
  }

  function handleCtCountChange(val: number) {
    const n = Math.max(1, Math.min(50, val || 1));
    setCtCount(n);
    setCtNames((prev) => {
      const base = addCtDialog?.existingCount ?? 0;
      if (n > prev.length) {
        const extra = Array.from({ length: n - prev.length }, (_, i) => `Container ${base + prev.length + i + 1}`);
        return [...prev, ...extra];
      }
      return prev.slice(0, n);
    });
  }

  function handleCtNameChange(idx: number, val: string) {
    setCtNames((prev) => prev.map((n, i) => (i === idx ? val : n)));
  }

  const addContainersMut = useMutation({
    mutationFn: ({ proformaId, names }: { proformaId: number; names: string[] }) =>
      apiRequest("POST", `/api/factory/v5/proforma/${proformaId}/add-containers`, { containerNames: names }),
    onSuccess: (_data, { names }) => {
      toast({ title: `Added ${names.length} container${names.length !== 1 ? "s" : ""}.` });
      setAddCtDialog(null);
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/v5/stock-allocation"] });
    },
    onError: (err: ClientErrorLike) => {
      toast({ title: "Error adding containers", description: err.message ?? "Unknown error", variant: "destructive" });
    },
  });

  function submitAddContainers() {
    if (!addCtDialog) return;
    const trimmed = ctNames.map((n) => n.trim());
    if (trimmed.some((n) => !n)) {
      toast({ title: "Validation error", description: "Container names must not be empty.", variant: "destructive" });
      return;
    }
    const uniq = new Set(trimmed);
    if (uniq.size !== trimmed.length) {
      toast({ title: "Validation error", description: "Container names must be unique.", variant: "destructive" });
      return;
    }
    addContainersMut.mutate({ proformaId: addCtDialog.proformaId, names: trimmed });
  }

  /* ── Close-Proforma dialog state ─────────────────────────────────────────── */
  const [closeDialog, setCloseDialog] = useState<{
    proformaId: number;
    proformaName: string;
  } | null>(null);

  const closeProformaMut = useMutation({
    mutationFn: (proformaId: number) => apiRequest("PATCH", `/api/factory/v5/proforma/${proformaId}/close`, {}),
    onSuccess: () => {
      toast({ title: "Proforma closed." });
      setCloseDialog(null);
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/v5/stock-allocation"] });
    },
    onError: (err: ClientErrorLike) => {
      toast({ title: "Error closing proforma", description: err.message ?? "Unknown error", variant: "destructive" });
    },
  });
  return {
    toast,
    selectedCompany,
    navigate,
    focusProformaId,
    openEditOnLoad,
    firstMatchRef,
    autoScrolledProformaIdRef,
    createDrawerOpen,
    setCreateDrawerOpen,
    expandedRows,
    setExpandedRows,
    hideZero,
    setHideZero,
    showNegativeOnly,
    setShowNegativeOnly,
    showGarbageWipers,
    setShowGarbageWipers,
    refreshFlash,
    setRefreshFlash,
    searchQuery,
    setSearchQuery,
    categoryFilter,
    setCategoryFilter,
    debouncedSearch,
    exportDialogOpen,
    setExportDialogOpen,
    exportIncludePositive,
    setExportIncludePositive,
    exportIncludeNegative,
    setExportIncludeNegative,
    exportIncludeZero,
    setExportIncludeZero,
    addCtDialog,
    setAddCtDialog,
    ctCount,
    ctNames,
    openAddContainers,
    handleCtCountChange,
    handleCtNameChange,
    addContainersMut,
    submitAddContainers,
    closeDialog,
    setCloseDialog,
    closeProformaMut,
  };
}
