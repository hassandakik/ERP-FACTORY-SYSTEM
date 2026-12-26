import type { UniversalExcelColumn } from "@shared/universal-excel/engineAsCell";
import { API } from "@/lib/api/endpoints";
// Extracted from ./DailyScan.tsx to keep that module under the source-size cap.
import { getErrorDetails } from "@shared/errorUtils";
import { OFFLINE_MODE_ENABLED } from "@/lib/featureFlags";
import { isKnownOffline } from "@/lib/offline/connectivityState";
import { queueFactoryBrowserScan } from "@/lib/offline/factoryBrowserScanCapture";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
  type RefObject,
} from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { formatNumber } from "@/lib/formatNumber";
import { visibleTabInterval } from "@/lib/queryPolicies";
import { type DayBale, formatDisplay, toLocalDateStr } from "./DailyScanTypes";
import { deriveDailyScanView, type SavedScan, type ScanFeedback } from "./getDailyScanPriority";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog, factoryProductionText } from "@/i18n/catalog/factory-production";
import { saveErrorToast } from "@/lib/saveErrorToast";

function storeSavedScan({
  savedScan,
  dailyQueryKey,
  onSelectedDay,
}: {
  savedScan: SavedScan;
  dailyQueryKey: readonly unknown[];
  onSelectedDay: boolean;
}) {
  if (!onSelectedDay) {
    // Refresh the actual production day without creating an empty cached day.
    void queryClient.invalidateQueries({
      queryKey: [API.factory.dailyBaleScans.path, "day", savedScan.scan_date],
      exact: true,
    });
  } else {
    queryClient.setQueryData<DayBale[]>(dailyQueryKey, (current = []) =>
      current.map((row) =>
        row.reference_number === savedScan.reference_number
          ? { ...row, scan_id: savedScan.id, scanned_at: savedScan.scanned_at }
          : row
      )
    );
  }
}

function queueDailyScan(baleId: number, companyId: number, businessDate: string, ref: string) {
  return queueFactoryBrowserScan({
    scanType: "daily",
    companyId,
    businessDate,
    baleId,
    referenceNumber: ref,
  });
}

function weightPrefix(weightKg: DayBale["weight_kg"] | undefined) {
  return weightKg
    ? `${factoryProductionText("factory-production.kg9", { weight_kg: String(formatNumber(parseFloat(weightKg))) })} `
    : "";
}

export function useDailyScanState() {
  const { t: mt } = useModuleTranslation(factoryProductionCatalog);
  const today = toLocalDateStr(new Date());
  const [selectedDate, setSelectedDate] = useState(today);
  const [scanInput, setScanInput] = useState("");
  const [scanning, setScanning] = useState(false);
  const [showScanned, setShowScanned] = useState(false);
  const [lastScan, setLastScan] = useState<ScanFeedback | null>(null);
  const lastScanTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scanRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();

  const showFeedback = (fb: ScanFeedback) => {
    if (lastScanTimer.current) clearTimeout(lastScanTimer.current);
    setLastScan(fb);
    lastScanTimer.current = setTimeout(() => setLastScan(null), 5000);
  };

  useEffect(() => {
    const t = setTimeout(() => scanRef.current?.focus(), 120);
    return () => clearTimeout(t);
  }, [selectedDate]);

  const isToday = selectedDate === today;
  const dailyQueryKey = [API.factory.dailyBaleScans.path, "day", selectedDate] as const;

  // One compact request replaces the old pair of 1,000-row produced + scan-log
  // requests. Local scan/remove mutations patch this cache directly, while a
  // slower visible-tab poll still picks up scans made by another workstation.
  const {
    data: dayBalesData,
    isLoading,
    isError,
    refetch,
  } = useQuery<DayBale[]>({
    queryKey: dailyQueryKey,
    queryFn: createQueryFn({ selectedDate, mt }),
    staleTime: isToday ? 30_000 : 10 * 60_000,
    refetchInterval: isToday ? visibleTabInterval(90_000) : false,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  // Sorting, lookups and totals are derived once per response. The scan input
  // re-renders this hook on every keystroke, and a day can hold thousands of bales.
  const { dayBales, baleByReference, scannedRefMap, unscanned, scanned, totalKg, scannedKg } = useMemo(
    () => deriveDailyScanView(dayBalesData),
    [dayBalesData]
  );
  const totalBales = dayBales.length;
  const allDone = totalBales > 0 && unscanned.length === 0;

  const handleScan = createHandleScan({
    scanInput,
    baleByReference,
    showFeedback,
    mt,
    selectedDate,
    setScanInput,
    scanRef,
    setScanning,
    dailyQueryKey,
  });

  const removeMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `${API.factory.dailyBaleScans.path}/${id}`);
      return id;
    },
    onSuccess: (id) =>
      queryClient.setQueryData<DayBale[]>(dailyQueryKey, (current = []) =>
        current.map((row) => (row.scan_id === id ? { ...row, scan_id: null, scanned_at: null } : row))
      ),
    onError: saveErrorToast(toast, { title: mt("factory-production.removeFailed") }),
  });

  const removeMutate = removeMutation.mutate;
  const removeScan = useCallback((id: number) => removeMutate(id), [removeMutate]);

  const handleExport = () =>
    exportDailyScans({ dayBales, scanned, unscanned, scannedRefMap, totalKg, totalBales, selectedDate, toast });
  return {
    refetch,
    isError,
    dayBalesData,
    allDone,
    handleExport,
    handleScan,
    isLoading,
    isToday,
    lastScan,
    removeMutation,
    removeScan,
    scanInput,
    scanRef,
    scanned,
    scannedKg,
    scannedRefMap,
    scanning,
    selectedDate,
    setLastScan,
    setScanInput,
    setSelectedDate,
    setShowScanned,
    showScanned,
    today,
    totalBales,
    totalKg,
    unscanned,
  };
}

async function exportDailyScans({
  dayBales,
  scanned,
  unscanned,
  scannedRefMap,
  totalKg,
  totalBales,
  selectedDate,
  toast,
}: Pick<ReturnType<typeof deriveDailyScanView>, "dayBales" | "scanned" | "unscanned" | "scannedRefMap" | "totalKg"> & {
  totalBales: number;
  selectedDate: string;
  toast: ReturnType<typeof useToast>["toast"];
}) {
  if (dayBales.length === 0) {
    toast({
      title: factoryProductionText("factory-production.nothingToExport"),
      description: factoryProductionText("factory-production.noBalesProducedOn2"),
    });
    return;
  }

  try {
    const { exportOperationalWorkbook } = await import("@/lib/operationalExcelExport");
    const rows = buildDailyScanExportRows({ scanned, unscanned, scannedRefMap });
    await exportOperationalWorkbook({
      title: factoryProductionText("factory-production.factoryDailyScan"),
      fileName: "daily-scan-" + selectedDate + ".xlsx",
      filters: [
        { label: factoryProductionText("factory-production.productionDate2"), value: formatDisplay(selectedDate) },
        { label: factoryProductionText("factory-production.scanned"), value: scanned.length + "/" + totalBales },
      ],
      sheets: [
        {
          name: formatDisplay(selectedDate).replaceAll("/", "-"),
          columns: [
            { key: "number", header: "#", type: "integer", width: 6 },
            { key: "reference", header: factoryProductionText("factory-production.refCode"), width: 18 },
            { key: "article", header: factoryProductionText("factory-production.articleCode"), width: 16 },
            { key: "product", header: factoryProductionText("factory-production.productName"), width: 32 },
            weightColumn(),
            { key: "produced", header: factoryProductionText("factory-production.dateProduced"), width: 16 },
            { key: "worker", header: factoryProductionText("factory-production.worker"), width: 20 },
            { key: "status", header: factoryProductionText("factory-production.status"), width: 12 },
            { key: "scannedAt", header: factoryProductionText("factory-production.scannedAt"), width: 14 },
          ],
          rows,
          footer: {
            number: null,
            reference: "TOTAL",
            article: "",
            product: "",
            weight: totalKg,
            produced: "",
            worker: "",
            status: `${scanned.length}/${totalBales} scanned`,
            scannedAt: "",
          },
        },
      ],
    });
  } catch (error: unknown) {
    toast({
      title: factoryProductionText("factory-production.exportFailed"),
      description:
        error instanceof Error ? error.message : factoryProductionText("factory-production.couldNotPrepareDaily"),
      variant: "destructive",
    });
  }
}

function buildDailyScanExportRows({
  scanned,
  unscanned,
  scannedRefMap,
}: Pick<ReturnType<typeof deriveDailyScanView>, "scanned" | "unscanned" | "scannedRefMap">) {
  // Use the same order visible in the scanner: scanned first, then missing.
  return [...scanned, ...unscanned].map((b, i) => {
    const scan = scannedRefMap.get(b.reference_number);
    return {
      number: i + 1,
      reference: b.reference_number,
      article: b.article_code || "",
      product: b.product_name || "",
      weight: b.weight_kg ? Number(b.weight_kg) : null,
      produced: b.date_bale_produced || "",
      worker: b.worker_name || "",
      status: scan
        ? factoryProductionText("factory-production.scanned")
        : factoryProductionText("factory-production.missing"),
      scannedAt: scan ? new Date(scan.scanned_at).toLocaleTimeString("en-GB") : "",
    };
  });
}

function createQueryFn({ selectedDate, mt }: { selectedDate: string; mt: typeof factoryProductionText }) {
  return async () => {
    const params = new URLSearchParams({ date: selectedDate, profile: "day" });
    const response = await fetch(`${API.factory.dailyBaleScans.path}?${params.toString()}`, {
      credentials: "include",
      cache: "no-cache",
    });
    if (!response.ok) throw new Error(mt("factory-production.failedToLoadDaily2"));
    return response.json();
  };
}

function createHandleScan({
  scanInput,
  baleByReference,
  showFeedback,
  mt,
  selectedDate,
  setScanInput,
  scanRef,
  setScanning,
  dailyQueryKey,
}: {
  scanInput: string;
  baleByReference: Map<string, DayBale>;
  showFeedback: (fb: ScanFeedback) => void;
  mt: typeof factoryProductionText;
  selectedDate: string;
  setScanInput: Dispatch<SetStateAction<string>>;
  scanRef: RefObject<HTMLInputElement | null>;
  setScanning: Dispatch<SetStateAction<boolean>>;
  dailyQueryKey: readonly unknown[];
}) {
  return async (code = scanInput) => {
    const ref = code.trim().toUpperCase();
    if (!ref) return;

    // The selected day is a view filter. Other production days need a server lookup.
    const bale = baleByReference.get(ref);
    if (bale?.scan_id != null) {
      showFeedback({
        type: "warn",
        refCode: ref,
        productName: bale?.product_name,
        articleCode: bale?.article_code,
        message: mt("factory-production.alreadyScannedFor", { selectedDate: String(formatDisplay(selectedDate)) }),
      });
      setScanInput("");
      setTimeout(() => scanRef.current?.focus(), 50);
      return;
    }

    setScanning(true);
    setScanInput("");

    try {
      if (OFFLINE_MODE_ENABLED && isKnownOffline()) {
        if (!bale?.company_id || bale.is_deleted || bale.date_bale_produced !== selectedDate)
          throw new Error(mt("factory-production.prepareThisProductionDay"));
        await queueDailyScan(bale.id, bale.company_id, selectedDate, ref);
      }
      const saveRes = await apiRequest("POST", API.factory.dailyBaleScans.path, {
        referenceNumber: ref,
      });
      const savedScan = (await saveRes.json()) as SavedScan;

      storeSavedScan({ savedScan, dailyQueryKey, onSelectedDay: bale != null && savedScan.scan_date === selectedDate });

      showFeedback({
        type: "success",
        refCode: ref,
        productName: bale?.product_name,
        articleCode: bale?.article_code,
        message: mt("factory-production.verifiedFor", {
          value: weightPrefix(bale?.weight_kg),
          scan_date: String(formatDisplay(savedScan.scan_date)),
        }),
      });
    } catch (error) {
      if (error instanceof Error && error.name === "OfflineQueued") {
        showFeedback({
          type: "warn",
          refCode: ref,
          productName: bale?.product_name,
          articleCode: bale?.article_code,
          message: mt("factory-production.savedOfflinePendingVerificatio"),
        });
        return;
      }
      showFeedback({
        type: "error",
        refCode: ref,
        message: getErrorDetails(error).optionalMessage || mt("factory-production.failedToRecordScan"),
      });
    } finally {
      setScanning(false);
      setTimeout(() => scanRef.current?.focus(), 50);
    }
  };
}

function weightColumn(): UniversalExcelColumn {
  return {
    key: "weight",
    header: factoryProductionText("factory-production.weightKg2"),
    type: "decimal",
    width: 14,
    numFmt: "#,##0.000",
  };
}
