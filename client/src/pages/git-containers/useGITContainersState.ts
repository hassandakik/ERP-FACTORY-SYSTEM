// Extracted from ./GITContainers.tsx to keep that module under the source-size cap.
import { getErrorDetails } from "@shared/errorUtils";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { useCompany } from "@/contexts/CompanyContext";
import { authenticatedUserQueryOptions } from "@/contracts/sessionQueryContracts";
import {
  DEFAULT_OTW_COL_VIS,
  EnrichedContainerRow,
  type EtaFilterValue,
  OTW_COLS,
  OtwColId,
} from "./gitContainerTypes";
import { useErpPhoneLayout } from "@/hooks/use-erp-phone-layout";
import { useContainerSummaryStats } from "./containerHelpers";
import { useGITContainersData } from "./useGITContainersData";
import { usePaginatedGITContainers } from "./usePaginatedGITContainers";
import { isExistingRecordReadOnlyRole } from "@shared/createOnlyRolePolicy";

import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { voidAsync } from "@/lib/voidAsync";
export function useGITContainersState({ embedded = false }: { embedded?: boolean } = {}) {
  const formatDisplayUsd = useDisplayUsdFormatter();
  const { data: user, isLoading: userLoading } = useQuery(authenticatedUserQueryOptions());
  const { selectedCompany } = useCompany();
  const isProperties = selectedCompany?.companyType === "properties";
  const { toast } = useToast();

  const effectiveRole = user?.currentRole ?? user?.role ?? "";
  const restrictedToCurrentCompany = !["Admin", "Developer", "Owner"].includes(effectiveRole);
  const [allCompaniesRequested, setAllCompanies] = useState(false);
  const allCompanies = !restrictedToCurrentCompany && allCompaniesRequested;
  const [companyFilter, setCompanyFilter] = useState("ALL");
  const [containerFilters, setContainerFilters] = useState<string[]>([]);
  const [supplierFilters, setSupplierFilters] = useState<string[]>([]);
  const [transporterFilters, setTransporterFilters] = useState<string[]>([]);
  const [agentFilters, setAgentFilters] = useState<string[]>([]);
  const [truckFilters, setTruckFilters] = useState<string[]>([]);
  const [locationFilters, setLocationFilters] = useState<string[]>([]);
  const [docsFilter, setDocsFilter] = useState("ALL");
  const [delayedFilter, setDelayedFilter] = useState("ALL");
  const [freightFilter, setFreightFilter] = useState("ALL");
  const [etaFilter, setEtaFilter] = useState<EtaFilterValue>("ALL");
  const [notesFilter, setNotesFilter] = useState("ALL");
  const [sortOrder, setSortOrder] = useState("DEFAULT");
  const [search, setSearch] = useState("");
  const [showFilters, setShowFilters] = useState(false);
  const isPhoneLayout = useErpPhoneLayout();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerContainer, setDrawerContainer] = useState<EnrichedContainerRow | null>(null);
  const [importResult, setImportResult] = useState<{
    updated: number;
    skipped: number;
    notFound: number;
    errors: string[];
    importId: string | null;
  } | null>(null);
  const [waSending, setWaSending] = useState(false);
  const CONTAINER_CHUNK_SIZE = 50;

  const fileInputRef = useRef<HTMLInputElement>(null);
  const printRef = useRef<HTMLDivElement>(null);

  const { colVis, toggleOtwCol, otwHiddenCount } = useGITColumnVisibility(user?.id);
  const headerScope = JSON.stringify([user?.id, effectiveRole, selectedCompany?.id, allCompanies, colVis]);
  const [headerFilterQuery, setHeaderFilterQuery] = useScopedHeaderFilter(headerScope);

  const allowedRoles = ["Admin", "Developer", "Owner", "ERP Tester", "View Only", "Create Only"];
  const isAllowed = allowedRoles.includes(effectiveRole);
  const isViewOnly = isExistingRecordReadOnlyRole(effectiveRole);

  const { data, isLoading, isError, error, refetch, loadContainerDetail, queryUrl, isFetching } =
    usePaginatedGITContainers({
      companyIdentity: allCompanies ? `all:${user?.id ?? "unknown"}` : (selectedCompany?.id ?? "no-company"),
      allCompanies,
      pageSize: CONTAINER_CHUNK_SIZE,
      companyFilter,
      containerFilters,
      supplierFilters,
      transporterFilters,
      agentFilters,
      truckFilters,
      locationFilters,
      docsFilter,
      delayedFilter,
      freightFilter,
      etaFilter,
      notesFilter,
      sortOrder,
      search,
      headerFilters: headerFilterQuery || undefined,
      enabled: !!isAllowed && !!selectedCompany,
    });

  const allContainers = data?.containers ?? [];

  const { importMutation, undoImportMutation } = useGITContainersData({
    isSupplierPartner: selectedCompany?.companyType === "supplier_partner",
    refetch: voidAsync(refetch),
    toast,
    setImportResult,
  });

  const filteredContainers = allContainers;

  const localSummary = useContainerSummaryStats({ filteredContainers });
  function displayTotals() {
    const summary = data?.summary;
    return {
      atSea: summary?.atSea ?? localSummary.atSea,
      atPort: summary?.atPort ?? localSummary.atPort,
      leftDar: summary?.leftDar ?? localSummary.leftDar,
      inTransit: summary?.inTransit ?? localSummary.inTransit,
      arrived: summary?.arrived ?? localSummary.arrived,
      delayed: summary?.delayed ?? localSummary.delayed,
      offloadOverdue: summary?.overdue ?? localSummary.offloadOverdue,
      totalCost: formatDisplayUsd(summary?.totalCost ?? localSummary.totalCostUsd, 0),
      totalTransport: formatDisplayUsd(summary?.totalTransport ?? localSummary.totalTransportUsd, 0),
      totalDuty: formatDisplayUsd(summary?.totalDuty ?? localSummary.totalDutyUsd, 0),
    };
  }

  function filterOptions() {
    const facets = data?.facets;
    return {
      companies: facets?.companies ?? [...new Set(allContainers.map((c) => c.companyName))].sort(),
      containerNumbers: facets?.containerNumbers ?? [...new Set(allContainers.map((c) => c.containerNumber))].sort(),
      suppliers:
        facets?.suppliers ??
        ([...new Set(allContainers.map((c) => c.supplierCode).filter(Boolean))].sort() as string[]),
      transporters:
        facets?.transporters ??
        ([...new Set(allContainers.map((c) => c.transporter).filter(Boolean))].sort() as string[]),
      agents: facets?.agents ?? ([...new Set(allContainers.map((c) => c.agent).filter(Boolean))].sort() as string[]),
      trucks:
        facets?.trucks ?? ([...new Set(allContainers.map((c) => c.numberPlate).filter(Boolean))].sort() as string[]),
      locations:
        facets?.locations ??
        ([...new Set(allContainers.map((c) => c.trackingLocation).filter(Boolean))].sort() as string[]),
      allEtaDates:
        facets?.etaDates ?? ([...new Set(allContainers.map((c) => c.eta).filter(Boolean))].sort() as string[]),
      hasContainersWithNoEta: facets?.hasContainersWithNoEta ?? allContainers.some((c) => !c.eta),
    };
  }

  async function openDrawer(c: EnrichedContainerRow) {
    setDrawerContainer(c);
    setDrawerOpen(true);
    try {
      const detail = await loadContainerDetail(
        c.id,
        data?.mode === "single" && data.companyId ? data.companyId : c.companyId,
        data?.mode === "all"
      );
      setDrawerContainer((current) => (current?.id === c.id ? detail : current));
    } catch (detailError) {
      toast({
        title: "Failed to load container details",
        description: getErrorDetails(detailError).message,
        variant: "destructive",
      });
    }
  }
  return {
    ...displayTotals(),
    ...filterOptions(),
    agentFilters,

    allCompanies,
    allContainers,
    headerFilter: { headerFilterQuery, setHeaderFilterQuery, headerScope, headerQueryUrl: queryUrl },
    canExportCompleteRows: !isFetching && !isError && !!data && !data.hasMore && data.containers.length === data.total,

    colVis,

    companyFilter,
    containerFilters,

    data,

    delayedFilter,
    docsFilter,
    drawerContainer,
    drawerOpen,
    embedded,
    error,
    etaFilter,
    fileInputRef,
    filteredContainers,
    freightFilter,

    importMutation,
    importResult,

    isAllowed,
    isError,
    isLoading,
    isPhoneLayout,
    isProperties,
    isViewOnly,

    locationFilters,

    notesFilter,

    openDrawer,
    otwHiddenCount,
    printRef,
    refetch,
    restrictedToCurrentCompany,
    search,
    setAgentFilters,
    setAllCompanies,
    setCompanyFilter,
    setContainerFilters,
    setDelayedFilter,
    setDocsFilter,
    setDrawerOpen,
    setEtaFilter,
    setFreightFilter,
    setImportResult,
    setLocationFilters,
    setNotesFilter,
    setSearch,
    setShowFilters,
    setSortOrder,
    setSupplierFilters,
    setTransporterFilters,
    setTruckFilters,
    setWaSending,
    showFilters,
    sortOrder,
    supplierFilters,

    toast,
    toggleOtwCol,

    transporterFilters,

    truckFilters,

    undoImportMutation,
    user,
    userLoading,
    waSending,
  };
}

function useGITColumnVisibility(userId: string | number | undefined) {
  // ── Column visibility (per-user, persisted to localStorage) ──────────────────
  const [colVis, setColVis] = useState<Record<OtwColId, boolean>>(DEFAULT_OTW_COL_VIS);
  useEffect(() => {
    if (!userId) return;
    try {
      const saved = localStorage.getItem(`otw_col_vis_${userId}`);
      if (saved) setColVis({ ...DEFAULT_OTW_COL_VIS, ...JSON.parse(saved) });
    } catch {
      // Storage is unavailable in private mode and can throw on quota; the value is a convenience, not state we need.
    }
  }, [userId]);
  function toggleOtwCol(id: OtwColId) {
    setColVis((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      try {
        if (userId) localStorage.setItem(`otw_col_vis_${userId}`, JSON.stringify(next));
      } catch {
        // Storage is unavailable in private mode and can throw on quota; the value is a convenience, not state we need.
      }
      return next;
    });
  }
  const otwHiddenCount = OTW_COLS.filter((c) => !colVis[c.id]).length;
  return { colVis, toggleOtwCol, otwHiddenCount };
}

// Header filter rules belong to one account, role, company scope and column layout:
// a change to any of them clears the rule so a hidden column never keeps filtering.
function useScopedHeaderFilter(scope: string) {
  const [state, setState] = useState({ scope, query: null as string | null });
  if (state.scope !== scope) setState({ scope, query: null });
  const query = state.scope === scope ? state.query : null;
  return [query, (next: string | null) => setState({ scope, query: next })] as const;
}
