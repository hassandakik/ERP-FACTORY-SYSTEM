// Extracted from ./GITContainers.tsx to keep that module under the source-size cap.
import { getErrorDetails } from "@shared/errorUtils";
import type { GitContainerCard } from "@shared/gitContainerCards";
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
import { trackingDisplayTotals, trackingFilterOptions } from "./trackingPresentation";
import { useGITContainersData } from "./useGITContainersData";
import { usePaginatedGITContainers } from "./usePaginatedGITContainers";
import { isExistingRecordReadOnlyRole } from "@shared/createOnlyRolePolicy";

import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { voidAsync } from "@/lib/voidAsync";
import { gitContainersText as t } from "@/i18n/catalog/git-containers";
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
  const [cardFilter, setCardFilter] = useState<GitContainerCard | null>(null);
  const [sortOrder, setSortOrder] = useState("DEFAULT");
  const [search, setSearch] = useState("");
  const [showFilters, setShowFilters] = useState(false);
  const isPhoneLayout = useErpPhoneLayout();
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
      cardFilter,
      headerFilters: headerFilterQuery || undefined,
      enabled: !!isAllowed && !!selectedCompany,
    });

  const allContainers = data?.containers ?? [];

  const { importMutation, undoImportMutation } = useGITContainersData({
    isSupplierPartner: selectedCompany?.companyType === "supplier_partner",
    refetch: voidAsync(refetch),
    setImportResult,
  });

  const filteredContainers = allContainers;

  const localSummary = useContainerSummaryStats({ filteredContainers });
  const { drawerOpen, setDrawerOpen, drawerContainer, openDrawer } = useContainerDrawer(data, loadContainerDetail);
  return {
    ...trackingDisplayTotals(data?.summary, localSummary, formatDisplayUsd),
    ...trackingFilterOptions(data?.facets, allContainers),
    agentFilters,

    allCompanies,
    allContainers,
    headerFilter: { headerFilterQuery, setHeaderFilterQuery, headerScope, headerQueryUrl: queryUrl },
    cardFilter,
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
    setCardFilter,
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

/** The details drawer: it opens on the list row at once, then shows the full record when it arrives. */
function useContainerDrawer(
  data: ReturnType<typeof usePaginatedGITContainers>["data"],
  loadContainerDetail: ReturnType<typeof usePaginatedGITContainers>["loadContainerDetail"]
) {
  const { toast } = useToast();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerContainer, setDrawerContainer] = useState<EnrichedContainerRow | null>(null);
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
        title: t("git-containers.failedLoadContainer"),
        description: getErrorDetails(detailError).message,
        variant: "destructive",
      });
    }
  }
  return { drawerOpen, setDrawerOpen, drawerContainer, openDrawer };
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
