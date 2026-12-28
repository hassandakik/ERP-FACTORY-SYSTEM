// Extracted from ./RetailStockCount.tsx to keep that module under the source-size cap.
import { defined } from "@shared/defined";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLoadedPages } from "@/hooks/use-loaded-pages";
import { downloadFromUrl, exportFileName } from "@/lib/exportFile";
import { useCompany } from "@/contexts/CompanyContext";
import { useToast } from "@/hooks/use-toast";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { getJson, type Location } from "./retailInventoryTypes";
import {
  fetchRetailStockCountSession,
  fetchRetailStockCountVariance,
  pageRetailStockCountSessions,
  type RetailStockCountHistoryPage,
  retailStockCountReportCsvUrl,
} from "@/pages/pos/retailApi";
import type { RetailStockCountLineStatus, RetailStockCountSession } from "@/pages/pos/retailTypes";
import { useRetailStockCountLineMutations, useRetailStockCountSessionMutations } from "./useRetailStockCountMutations";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog, retailText } from "@/i18n/catalog/retail";

export const STATUS_LABELS: Record<string, string> = {
  get draft() {
    return retailText("retail.draft");
  },
  get counting() {
    return retailText("retail.counting");
  },
  get review() {
    return retailText("retail.review");
  },
  get finalized() {
    return retailText("retail.finalized");
  },
  get canceled() {
    return retailText("retail.canceled");
  },
};

export const LINE_STATUS_LABELS: Record<RetailStockCountLineStatus, string> = {
  get uncounted() {
    return retailText("retail.uncounted");
  },
  get counted() {
    return retailText("retail.counted");
  },
  get variance() {
    return retailText("retail.variance");
  },
  get unexpected() {
    return retailText("retail.unexpected");
  },
};

export function statusClass(status: string): string {
  if (status === "finalized") return "bg-success-soft text-success-soft-foreground";
  if (status === "canceled") return "bg-muted text-muted-foreground";
  if (status === "counting") return "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300";
  if (status === "review") return "bg-warning-soft text-warning-soft-foreground";
  return "bg-muted text-foreground";
}

export function lineStatusClass(status: RetailStockCountLineStatus): string {
  if (status === "variance") return "text-warning-soft-foreground font-medium";
  if (status === "unexpected") return "text-destructive font-medium";
  if (status === "uncounted") return "text-muted-foreground";
  return "";
}

const sessionPages = {
  rowsOf: (response: RetailStockCountHistoryPage) => response.items,
  rowKey: (session: RetailStockCountSession) => session.id,
  merge: (first: RetailStockCountHistoryPage, items: RetailStockCountSession[]) => ({ ...first, items }),
};

function fetchSessions(request: { page: number; pageSize: number; locationId: number | ""; headerFilters: string }) {
  return pageRetailStockCountSessions({
    page: request.page,
    pageSize: request.pageSize,
    locationId: request.locationId || undefined,
    headerFilters: request.headerFilters || undefined,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
  });
}

export function useRetailStockCountState() {
  const { t } = useModuleTranslation(retailCatalog);

  const { selectedCompany } = useCompany();
  const companyId = selectedCompany?.id;
  const { toast } = useToast();
  const [exportingCsv, setExportingCsv] = useState(false);
  const exportStockCountCsv = async () => {
    setExportingCsv(true);
    try {
      await downloadFromUrl(retailStockCountReportCsvUrl(locationId || undefined), {
        fileName: exportFileName("stock count report", "csv"),
      });
    } catch (error) {
      toast({
        title: t("retail.useRetailStockCountState.exportFailed"),
        description: error instanceof Error ? error.message : retailText("retail.pleaseTryAgain"),
        variant: "destructive",
      });
    } finally {
      setExportingCsv(false);
    }
  };
  const recordChanges = useExistingRecordChangeAccess();
  const canChangeCounts = recordChanges.allowed;
  const retailEnabled = selectedCompany?.companyType === "retail";
  const [locationId, setLocationId] = useState<number | "">("");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [scanText, setScanText] = useState("");
  const [includeAllVariants, setIncludeAllVariants] = useState(false);
  const [finalizeOpen, setFinalizeOpen] = useState(false);
  const [allowUncounted, setAllowUncounted] = useState(false);
  const [confirmVariance, setConfirmVariance] = useState(false);
  const [finalizeNotes, setFinalizeNotes] = useState("");
  const [sessionPage, setSessionPage] = useState(1);
  const [reportPage, setReportPage] = useState(1);
  const [sessionHeaders, setSessionHeadersState] = useState("");
  const [reportHeaders, setReportHeadersState] = useState("");
  const setSessionHeaders = (value: string) => {
    setSessionPage(1);
    setSessionHeadersState(value);
  };
  const setReportHeaders = (value: string) => {
    setReportPage(1);
    setReportHeadersState(value);
  };
  const scanRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setSelectedId(null);
    setLocationId("");
    setFinalizeOpen(false);
    setFinalizeNotes("");
    setAllowUncounted(false);
    setConfirmVariance(false);
    setScanText("");
    setSessionPage(1);
    setReportPage(1);
    setSessionHeadersState("");
    setReportHeadersState("");
  }, [companyId]);

  const locationsQuery = useQuery({
    queryKey: ["retail-stock-count-locations", companyId],
    queryFn: () => getJson<Location[]>(API.locations.list.path),
    enabled: retailEnabled,
  });
  const locations = (locationsQuery.data ?? []).filter((location) => location.id > 0);

  useEffect(() => {
    if (!locationId && locations.length === 1) setLocationId(locations[0].id);
  }, [locationId, locations]);

  const sessionsQuery = useLoadedPages({
    page: sessionPage,
    onPageChange: setSessionPage,
    scope: JSON.stringify([companyId, locationId, sessionHeaders]),
    ...sessionPages,
    pageQuery: (page) => ({
      queryKey: ["retail-stock-counts", companyId, locationId, sessionHeaders, page],
      queryFn: () => fetchSessions({ page, pageSize: 20, locationId, headerFilters: sessionHeaders }),
      enabled: retailEnabled,
      refetchInterval: 30_000,
    }),
  });

  const sessionQuery = useQuery({
    queryKey: ["retail-stock-count", companyId, selectedId],
    queryFn: () => fetchRetailStockCountSession(selectedId as number),
    enabled: retailEnabled && Boolean(selectedId),
    refetchInterval: 10_000,
  });
  const scopedSession = sessionQuery.data as (RetailStockCountSession & { companyId?: number }) | undefined;
  const session: RetailStockCountSession | null =
    scopedSession && (scopedSession.companyId === undefined || scopedSession.companyId === companyId)
      ? scopedSession
      : null;

  const reportQuery = useLoadedPages({
    page: reportPage,
    onPageChange: setReportPage,
    scope: JSON.stringify([companyId, locationId, reportHeaders]),
    ...sessionPages,
    pageQuery: (page) => ({
      queryKey: ["retail-stock-count-report", companyId, locationId, reportHeaders, page],
      queryFn: () => fetchSessions({ page, pageSize: 25, locationId, headerFilters: reportHeaders }),
      enabled: retailEnabled,
    }),
  });

  const varianceQuery = useQuery({
    queryKey: ["retail-stock-count-variance", companyId, session?.id, session?.status],
    queryFn: () => fetchRetailStockCountVariance(defined(session, "stock count session").id),
    enabled: retailEnabled && Boolean(companyId && selectedId && session?.status === "finalized"),
  });

  const { createMutation, transitionMutation, finalizeMutation } = useRetailStockCountSessionMutations({
    session,
    locationId,
    includeAllVariants,
    allowUncounted,
    confirmVariance,
    finalizeNotes,
    recordChanges,
    setSelectedId,
    setFinalizeOpen,
    scanRef,
  });
  const { scanMutation, lineMutation } = useRetailStockCountLineMutations({ session, recordChanges, setScanText });

  const lines = useMemo(() => session?.lines ?? [], [session]);
  const canCount = canChangeCounts && session?.status === "counting";
  const report = reportQuery.data ? { summary: reportQuery.data.summary, sessions: reportQuery.data.items } : undefined;
  return {
    allowUncounted,
    canChangeCounts,
    canCount,
    companyId,
    confirmVariance,
    createMutation,
    exportStockCountCsv,
    exportingCsv,
    finalizeMutation,
    finalizeNotes,
    finalizeOpen,
    includeAllVariants,
    lineMutation,
    lines,
    locationId,
    locations,
    recordChanges,
    report,
    retailEnabled,
    scanMutation,
    scanRef,
    scanText,
    selectedId,
    session,
    sessionsQuery,
    sessionPage,
    setSessionPage,
    reportPage,
    setReportPage,
    sessionHeaders,
    setSessionHeaders,
    reportHeaders,
    setReportHeaders,
    reportQuery,
    setAllowUncounted,
    setConfirmVariance,
    setFinalizeNotes,
    setFinalizeOpen,
    setIncludeAllVariants,
    setLocationId,
    setScanText,
    setSelectedId,
    transitionMutation,
    varianceQuery,
  };
}
