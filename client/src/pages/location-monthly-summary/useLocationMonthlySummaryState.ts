import { shouldIgnoreTableShortcut } from "@/lib/keyboardActivation";
import { locationMonthlyScopeKey } from "./locationMonthlyScopeKey";
export { locationMonthlyScopeKey } from "./locationMonthlyScopeKey";
// Extracted from ./LocationMonthlySummary.tsx to keep that module under the source-size cap.
import { useQuery } from "@tanstack/react-query";
import { useLocation, useParams } from "wouter";
import { useBackToParent } from "@/hooks/use-back-to-parent";
import { useEscapeToParent } from "@/hooks/use-escape-to-parent";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { getDefaultPeriodValue } from "@/components/ui/period-filter";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useCursorNav } from "@/contexts/CursorNavContext";
import type { AuthMe } from "@shared/apiTypes";
import { useMobileCardTable } from "@/components/ui/mobile-card-table";
import { applyLoadedColumnHeaders } from "@shared/loadedColumnHeaders";
import {
  stockMovementMonthlyContract,
  stockMovementMonthlyKinds,
  stockMovementMonthlyValues,
} from "@shared/stockMovementMonthlyHeaders";
import { useCompany } from "@/contexts/CompanyContext";
import { formatNumber } from "@/lib/format/numbers";
import {
  useView,
  type MonthlyData,
  type MonthlyDetailResponse,
  type LocationMonthlySummaryData,
} from "./LocationMonthlySummaryData";
import { monthlySummaryText } from "@/i18n/catalog/monthly-summary";
export { type MonthlyData } from "./LocationMonthlySummaryData";

export function toSafeNumber(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

/** Read as text: `new Date("2026-01-01")` is still 2025 west of Greenwich. */
export const periodYear = (isoDate: string) => Number(isoDate.slice(0, 4)) || new Date().getFullYear();

export function hasActivity(m: MonthlyData) {
  return (
    toSafeNumber(m.inwardQty) > 0 ||
    toSafeNumber(m.outwardQty) > 0 ||
    toSafeNumber(m.openingQty) !== 0 ||
    toSafeNumber(m.closingQty) !== 0
  );
}

export function projectLocationMonthlySales<
  T extends {
    outwardQty: number;
    outwardValue: number;
    outwardRate: number;
    soldQty?: number;
    soldValue?: number;
    soldRate?: number;
  },
>(row: T): T {
  return {
    ...row,
    outwardQty: row.soldQty ?? row.outwardQty,
    outwardValue: row.soldValue ?? row.outwardValue,
    outwardRate: row.soldRate ?? row.outwardRate,
  };
}

export function useLocationMonthlySummaryState({ posUser }: { posUser?: AuthMe } = {}) {
  const { selectedCompany } = useCompany();
  const mobileCards = useMobileCardTable();
  const mobileCardsSecondary = useMobileCardTable();
  const { formatAmount } = useCurrencyContext();
  const { registerCursorNav, clearCursorNav } = useCursorNav();
  const params = useParams();
  const locationId = parseInt(params.locationId || "0");
  const stockItemId = parseInt(params.stockItemId || "0");
  const [, navigate] = useLocation();
  const handleBack = useBackToParent();

  const isAllLocationsMode = locationId === 0;

  const [periodFilter, setPeriodFilter] = useView("periodFilter", () => getDefaultPeriodValue("this_year"));
  const [selectedRowIndex, setSelectedRowIndex] = useView<number>("selectedRowIndex", -1);
  const [showAllMonths, setShowAllMonths] = useView("showAllMonths", true);
  const [movementHeaders, setMovementHeaders] = useState("");
  const tableScrollContainer = useRef<HTMLDivElement>(null);

  // Drill-down detail dialog state
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailYear, setDetailYear] = useState(new Date().getFullYear());
  const [detailMonth, setDetailMonth] = useState(0);
  const [detailMonthName, setDetailMonthName] = useState("");
  const [detailDirection, setDetailDirection] = useState<"in" | "out">("out");
  const scopeKey = locationMonthlyScopeKey({
    companyId: selectedCompany?.id,
    role: posUser?.role,
    stockItemId,
    locationId,
    fromDate: periodFilter.fromDate,
    toDate: periodFilter.toDate,
  });
  useEffect(() => {
    setMovementHeaders("");
    setSelectedRowIndex(-1);
    setDetailOpen(false);
    setDetailMonth(0);
  }, [scopeKey, setSelectedRowIndex]);

  const detailQuery = useQuery<MonthlyDetailResponse>({
    queryKey: [
      `/api/locations/${locationId}/stock-items/${stockItemId}/monthly-detail`,
      selectedCompany?.id,
      posUser?.role,
      { year: detailYear, month: detailMonth },
    ],
    queryFn: async () => {
      const res = await fetch(
        `/api/locations/${locationId}/stock-items/${stockItemId}/monthly-detail?year=${detailYear}&month=${detailMonth}`,
        { credentials: "include" }
      );
      if (!res.ok) throw new Error(monthlySummaryText("monthly-summary.failedToFetchDetail"));
      return res.json();
    },
    enabled: detailOpen && !isAllLocationsMode && stockItemId > 0 && locationId > 0 && detailMonth > 0,
  });

  const apiUrl = isAllLocationsMode
    ? `/api/stock-items/${stockItemId}/monthly-summary?startDate=${periodFilter.fromDate}&endDate=${periodFilter.toDate}`
    : `/api/locations/${locationId}/stock-items/${stockItemId}/monthly-summary?startDate=${periodFilter.fromDate}&endDate=${periodFilter.toDate}`;

  const queryKey = isAllLocationsMode
    ? [
        `/api/stock-items/${stockItemId}/monthly-summary`,
        selectedCompany?.id,
        posUser?.role,
        { startDate: periodFilter.fromDate, endDate: periodFilter.toDate },
      ]
    : [
        `/api/locations/${locationId}/stock-items/${stockItemId}/monthly-summary`,
        selectedCompany?.id,
        posUser?.role,
        { startDate: periodFilter.fromDate, endDate: periodFilter.toDate },
      ];
  const {
    data: rawData,
    isLoading,
    isError,
    refetch,
  } = useQuery<LocationMonthlySummaryData>({
    queryKey,
    queryFn: async () => {
      const response = await fetch(apiUrl, { credentials: "include" });
      if (!response.ok) throw new Error(monthlySummaryText("monthly-summary.failedToFetch"));
      return response.json();
    },
    enabled: stockItemId > 0,
  });

  // The endpoint keeps outwardQty/outwardValue as inventory valuation inputs.
  // The Stock Out display is sales-only and must use the separately authorized
  // sold quantity/revenue projection, never transfer or adjustment cost.
  const data = useMemo<LocationMonthlySummaryData | undefined>(() => {
    if (!rawData) return undefined;
    return {
      ...rawData,
      monthlyData: rawData.monthlyData.map(projectLocationMonthlySales),
      grandTotal: projectLocationMonthlySales(rawData.grandTotal),
    };
  }, [rawData]);

  const visibleRows = useMemo(() => {
    if (!data?.monthlyData) return [];
    return showAllMonths ? data.monthlyData : data.monthlyData.filter(hasActivity);
  }, [data?.monthlyData, showAllMonths]);
  const tableRows = useMemo(() => {
    const headers =
      stockMovementMonthlyContract.parse(movementHeaders || undefined) ?? stockMovementMonthlyContract.empty;
    return applyLoadedColumnHeaders(
      visibleRows,
      headers,
      stockMovementMonthlyValues,
      stockMovementMonthlyKinds
    ) as typeof visibleRows;
  }, [movementHeaders, visibleRows]);

  const handleMonthClick = useCallback(
    (month: number) => {
      if (!isAllLocationsMode) {
        const year = periodYear(periodFilter.fromDate);
        navigate(`/locations/${locationId}/stock-items/${stockItemId}/vouchers/${year}/${month}`);
      }
    },
    [isAllLocationsMode, locationId, navigate, periodFilter.fromDate, stockItemId]
  );

  const fmtQty = (value: unknown) => {
    const n = toSafeNumber(value);
    if (n === 0) return "—";
    return formatNumber(n, { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  };

  const fmtRate = (value: unknown) => {
    const n = toSafeNumber(value);
    if (n === 0) return "—";
    return formatNumber(n, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  const fmtVal = (value: unknown) => {
    const n = toSafeNumber(value);
    if (n === 0) return "—";
    return formatAmount(n);
  };

  useEscapeToParent("/location-inventory");

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" || shouldIgnoreTableShortcut(e) || !tableRows.length) return;

      if (e.key === "ArrowUp" || e.key === "ArrowDown") {
        e.preventDefault();
        moveMonthSelection(e.key, selectedRowIndex, tableRows.length, setSelectedRowIndex);
      } else if (e.key === "Enter") {
        e.preventDefault();
        if (!isAllLocationsMode && selectedRowIndex >= 0) {
          handleMonthClick(tableRows[selectedRowIndex].month);
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown, { capture: true });
    return () => window.removeEventListener("keydown", handleKeyDown, { capture: true });
  }, [selectedRowIndex, tableRows, isAllLocationsMode, handleMonthClick, setSelectedRowIndex]);

  useEffect(() => {
    if (selectedRowIndex < 0 || !tableScrollContainer.current) return;
    const rowElement = tableScrollContainer.current.querySelector(`[data-row-index="${selectedRowIndex}"]`);
    if (rowElement) rowElement.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [selectedRowIndex]);

  useEffect(() => {
    registerCursorNav({
      canNavigateUp: selectedRowIndex > -1,
      canNavigateDown: tableRows.length > 0 && (selectedRowIndex === -1 || selectedRowIndex < tableRows.length - 1),
      onUp: () => setSelectedRowIndex((prev) => Math.max(-1, prev - 1)),
      onDown: () =>
        setSelectedRowIndex((prev) => {
          if (prev === -1) return 0;
          if (prev < tableRows.length - 1) return prev + 1;
          return prev;
        }),
    });
    return () => clearCursorNav();
  }, [clearCursorNav, registerCursorNav, selectedRowIndex, tableRows, setSelectedRowIndex]);
  return {
    refetch,
    isError,
    data,
    detailDirection,
    detailQuery,
    detailMonthName,
    detailOpen,
    detailYear,
    fmtQty,
    fmtRate,
    fmtVal,
    formatAmount,
    handleBack,
    handleMonthClick,
    isAllLocationsMode,
    isLoading,
    mobileCards,
    mobileCardsSecondary,
    periodFilter,
    posUser,
    selectedRowIndex,
    setDetailDirection,
    setDetailMonth,
    setDetailMonthName,
    setDetailOpen,
    setDetailYear,
    setPeriodFilter,
    setShowAllMonths,
    showAllMonths,
    tableScrollContainer,
    tableRows,
    visibleRows,
    movementHeaders,
    setMovementHeaders,
  };
}

function moveMonthSelection(
  key: "ArrowUp" | "ArrowDown",
  selected: number,
  count: number,
  select: React.Dispatch<React.SetStateAction<number>>
) {
  if (key === "ArrowUp") select((prev) => Math.max(-1, prev - 1));
  else if (selected === -1) select(0);
  else if (selected < count - 1) select((prev) => prev + 1);
}
