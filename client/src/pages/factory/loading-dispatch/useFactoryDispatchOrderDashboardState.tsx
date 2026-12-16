import { scopedHistoryViewState } from "@/hooks/use-history-view-state";
// Extracted from ./FactoryDispatchOrderDashboard.tsx to keep that module under the source-size cap.
import { useMemo, useState } from "react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { FileSpreadsheet, History, ReceiptText, Truck } from "lucide-react";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { useOptionalCompany } from "@/contexts/CompanyContext";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { useToast } from "@/hooks/use-toast";
import { downloadFromUrl, exportFileName } from "@/lib/exportFile";
import {
  json,
  type HistoryPage,
  type Overview,
  type Props,
  type ReleaseGate,
  type Section,
  type Source,
} from "./FactoryDispatchOrderDashboardTypes";

const useView = scopedHistoryViewState("factory-dispatch-dashboard");

export function useFactoryDispatchOrderDashboardState({
  orderId,
  companyId,
  onOpenTrip,
  onCompareAll,
  onPhysicalReport,
}: Props) {
  const { formatDisplayDateTime } = useDateFormat();
  const [section, setSection] = useView<Section>("section", "TRIPS");
  const [source, setSource] = useView<Source>("source", "ALL");
  const [filterTrip, setFilterTrip] = useView("filterTrip", "ALL");
  const [search, setSearch] = useView("search", "");
  const [expanded, setExpanded] = useView<string | null>("expanded", null);
  const base = "/api/factory/customer-orders/" + orderId + "/loading-dispatches/order-overview";
  const { toast } = useToast();
  const [exportingExcel, setExportingExcel] = useState(false);
  const exportOrderExcel = async () => {
    setExportingExcel(true);
    try {
      await downloadFromUrl(base + "/report.xlsx", { fileName: exportFileName("dispatch order " + orderId, "xlsx") });
    } catch (error) {
      toast({
        title: "Export failed",
        description: error instanceof Error ? error.message : "Please try again.",
        variant: "destructive",
      });
    } finally {
      setExportingExcel(false);
    }
  };
  const selectedCompany = useOptionalCompany()?.selectedCompany;
  const scopeKey = companyQueryKey(base, companyId, selectedCompany?.role);
  const sameCompany = !selectedCompany || selectedCompany.id === companyId;
  const info = useQuery<Overview>({
    queryKey: scopeKey,
    placeholderData: () => undefined,
    queryFn: () => json<Overview>(base),
    enabled: sameCompany && Boolean(companyId) && Number.isSafeInteger(orderId) && orderId > 0,
    refetchInterval: 20000,
  });
  const gate = useQuery<ReleaseGate>({
    queryKey: companyQueryKey(base.replace("/order-overview", "/release-readiness"), companyId),
    queryFn: () => json<ReleaseGate>(base.replace("/order-overview", "/release-readiness")),
    enabled: sameCompany && Boolean(companyId) && Number.isSafeInteger(orderId) && orderId > 0,
    // Run automatically and refresh after the order-level evidence changes.
    staleTime: 0,
    refetchInterval: 20000,
    refetchOnWindowFocus: true,
  });
  const value =
    sameCompany && info.data?.companyId === companyId && info.data?.order.id === orderId && !info.isPlaceholderData
      ? info.data
      : undefined;
  const history = useInfiniteQuery<HistoryPage, Error>({
    queryKey: [...scopeKey, "history", source, filterTrip],
    placeholderData: () => undefined,
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams({ source, limit: "25" });
      if (pageParam) params.set("cursor", String(pageParam));
      if (filterTrip !== "ALL") params.set("dispatchId", filterTrip);
      return json<HistoryPage>(base + "/history?" + params.toString());
    },
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: sameCompany && Boolean(companyId) && section === "HISTORY",
  });
  const historyRows = useMemo(() => history.data?.pages.flatMap((page) => page.entries) ?? [], [history.data]);
  const filteredTrips = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (value?.trips ?? []).filter(
      (t) =>
        !q ||
        [String(t.dispatchNumber), t.status, t.financialStatus, t.notes, t.poNumber, t.supplierCode].some((v) =>
          String(v ?? "")
            .toLowerCase()
            .includes(q)
        )
    );
  }, [value?.trips, search]);
  const date = (s: string | null | undefined) => (s ? formatDisplayDateTime(s) : "—");
  const label = (s: string) =>
    s
      .replaceAll("_", " ")
      .toLowerCase()
      .replace(/(^|\s)\S/g, (v) => v.toUpperCase());
  const sectionItems: Array<{ id: Section; title: string; count?: number; icon: typeof Truck }> = [
    { id: "TRIPS", title: "Trucks", count: value?.trips.length, icon: Truck },
    { id: "CHARGES", title: "Charges", count: value?.charges.length, icon: ReceiptText },
    { id: "PO_FILES", title: "ERP PO files", count: value?.summary.generatedPoFiles, icon: FileSpreadsheet },
    { id: "HISTORY", title: "History", icon: History },
  ];
  const tripControls = { filterTrip, filteredTrips, setFilterTrip };
  return {
    date,
    filterScope: JSON.stringify([companyId, orderId, selectedCompany?.role]),
    expanded,
    exportOrderExcel,
    exportingExcel,
    ...tripControls,
    gate,
    history,
    historyRows,
    info,
    label,
    onCompareAll,
    onOpenTrip,
    onPhysicalReport,
    orderId,
    search,
    section,
    sectionItems,
    setExpanded,
    setSearch,
    setSection,
    setSource,
    source,
    value,
  };
}
