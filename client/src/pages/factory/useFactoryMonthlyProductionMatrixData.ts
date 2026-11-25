import { useHistoryViewState } from "@/hooks/use-history-view-state";
// Extracted from ./useFactoryMonthlyProductionMatrixState.tsx
import { useFactoryMhdView } from "@/hooks/use-factory-mhd-view";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useIsMobile } from "@/hooks/use-mobile";
import { useErpPhoneLayout } from "@/hooks/use-erp-phone-layout";
import { useEffect, useMemo, useState } from "react";
import { useLocation, useSearch } from "wouter";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import { useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { useToast } from "@/hooks/use-toast";
import { currentMonth, prettyMonth, type MatrixResponse } from "./FactoryMonthlyProductionMatrixCurrentMonth";

export function useFactoryMonthlyProductionMatrixData() {
  const mhd = useFactoryMhdView();
  const isMobile = useIsMobile();
  const isPhoneLayout = useErpPhoneLayout();
  const showMobileCards = isMobile || isPhoneLayout;
  const { selectedCompany } = useCompany();
  const [, navigate] = useLocation();
  const returnMonths =
    new URLSearchParams(useSearch())
      .get("months")
      ?.split(",")
      .filter((month) => /^\d{4}-(0[1-9]|1[0-2])$/.test(month)) ?? [];
  const { t, language } = useApplicationLanguage();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  // The row order is shared company data; read-only roles see it but never save it.
  const recordChanges = useExistingRecordChangeAccess();
  const queryKey = companyQueryKey("/api/factory/monthly-production-matrix", selectedCompany?.id);
  const { data, isLoading, error, refetch, isFetching } = useQuery<MatrixResponse>({
    queryKey,
    enabled: !!selectedCompany?.id,
    queryFn: async () => {
      const response = await fetch("/api/factory/monthly-production-matrix", { credentials: "include" });
      if (!response.ok) throw new Error(t("monthlyProduction.couldNotLoad"));
      return response.json();
    },
    staleTime: 60_000,
  });
  const [search, setSearch] = useHistoryViewState("factory-production-matrix:search", "");
  const [selectedCategories, setSelectedCategories] = useHistoryViewState<string[]>("factory-production-matrix:selectedCategories", []);
  const [mode, setMode] = useHistoryViewState<"all" | "selected">("factory-production-matrix:mode", returnMonths.length ? "selected" : "all");
  const [pickedMonth, setPickedMonth] = useHistoryViewState("factory-production-matrix:pickedMonth", currentMonth);
  const [pickedMonths, setPickedMonths] = useHistoryViewState<string[]>("factory-production-matrix:pickedMonths", [...new Set(returnMonths)].sort());
  const [orderedIds, setOrderedIds] = useState<number[]>([]);
  const [draggingId, setDraggingId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [exportProgress, setExportProgress] = useState("");
  const [moveItemId, setMoveItemId] = useState<number | null>(null);
  const [moveRowNumber, setMoveRowNumber] = useState("");
  const [moveSearch, setMoveSearch] = useState("");
  const [destinationId, setDestinationId] = useState<number | null>(null);

  useEffect(() => {
    if (data) setOrderedIds(data.rowOrder);
  }, [data]);

  const allMonths = useMemo(() => {
    const observed = (data?.monthly ?? []).map((row) => row.month).filter((m) => /^\d{4}-\d{2}$/.test(m));
    const first = [...observed, currentMonth()].sort()[0];
    const last = [...observed, currentMonth()].sort().at(-1) ?? currentMonth();
    const [sy, sm] = first.split("-").map(Number);
    const [ey, em] = last.split("-").map(Number);
    const months: string[] = [];
    for (let y = sy, m = sm; y < ey || (y === ey && m <= em); m++) {
      if (m > 12) {
        m = 1;
        y++;
      }
      months.push(String(y) + "-" + String(m).padStart(2, "0"));
    }
    return months;
  }, [data?.monthly]);
  const months = mode === "all" ? allMonths : [...pickedMonths].sort();
  // Intl.DateTimeFormat is expensive when called in thousands of table cells.
  // Cache a label once per displayed month, and reuse it in titles and ARIA text.
  const monthKey = months.join("|");
  const monthLabels = useMemo(() => {
    const locale = language === "ar" ? "ar" : language === "fr" ? "fr" : "en";
    return new Map(
      monthKey
        .split("|")
        .filter(Boolean)
        .map((month) => [month, prettyMonth(month, locale)])
    );
  }, [monthKey, language]);
  const monthLabel = (month: string) => monthLabels.get(month) ?? month;
  return {
    mhd,
    showMobileCards,
    navigate,
    t,
    language,
    toast,
    queryClient,
    recordChanges,
    queryKey,
    data,
    isLoading,
    error,
    refetch,
    isFetching,
    search,
    setSearch,
    selectedCategories,
    setSelectedCategories,
    mode,
    setMode,
    pickedMonth,
    setPickedMonth,
    pickedMonths,
    setPickedMonths,
    orderedIds,
    setOrderedIds,
    draggingId,
    setDraggingId,
    saving,
    setSaving,
    exportingExcel,
    setExportingExcel,
    exportProgress,
    setExportProgress,
    moveItemId,
    setMoveItemId,
    moveRowNumber,
    setMoveRowNumber,
    moveSearch,
    setMoveSearch,
    destinationId,
    setDestinationId,
    months,
    monthLabel,
  };
}
