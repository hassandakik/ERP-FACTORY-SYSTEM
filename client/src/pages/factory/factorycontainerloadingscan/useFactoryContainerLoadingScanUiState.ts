// Extracted from ./useFactoryContainerLoadingScanData.ts
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation, useSearch } from "wouter";
import { useFactoryOperationalLocations } from "@/hooks/useFactoryOperationalLocations";
import { useToast } from "@/hooks/use-toast";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import type { CameraScanFeedback } from "@/components/MobileBarcodeScanner";
import { useAppMode } from "@/contexts/AppModeContext";
import { useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import {
  type FactoryContainerLoadingTranslationKey,
  translateFactoryContainerLoadingText,
} from "@/i18n/factoryContainerLoadingTranslations";
import { getApiRequest } from "@/lib/factoryApi";
import type { Customer, Location, OrderDetail, Proforma } from "./types";
import { useScanFlashReset } from "./scanFeedback";

import { toIsoLocalDate } from "@/lib/format/dates";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog, factoryLoadingText } from "@/i18n/catalog/factory-loading";
export function useFactoryContainerLoadingScanUiState() {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  const { toast } = useToast();
  const [, navigate] = useLocation();
  const search = useSearch();
  const appMode = useAppMode();
  const { language } = useApplicationLanguage();
  const tr = useCallback(
    (key: FactoryContainerLoadingTranslationKey, params?: Record<string, string | number>) =>
      translateFactoryContainerLoadingText(key, language, params),
    [language]
  );
  const modeApiRequest = getApiRequest(appMode);
  // Scanning bales, notes, import, removal and finalize all change an existing
  // loading; starting a loading creates one via POST /api/factory/customer-orders-loading.
  const recordChanges = useExistingRecordChangeAccess();
  const canCreateLoading = recordChanges.canCreate("POST", "/api/factory/customer-orders-loading");
  const continuationFromOrderId = new URLSearchParams(search).get("continuationFromOrderId");

  const [selectedCustomerId, setSelectedCustomerId] = useState<string>("");
  const [selectedLocationId, setSelectedLocationId] = useState<string>("");
  const [orderDate] = useState(() => toIsoLocalDate(new Date()));
  const [orderId, setOrderId] = useState<number | null>(null);
  const [isResuming, setIsResuming] = useState(false);
  const [loadingNote, setLoadingNote] = useState<string>("");
  const [scanCode, setScanCode] = useState("");
  const [scanFlash, setScanFlash] = useState<"success" | "error" | null>(null);
  const [cameraScanFeedback, setCameraScanFeedback] = useState<CameraScanFeedback | null>(null);
  const [showScanSuccessPopup, setShowScanSuccessPopup] = useState(false);
  const [showScanErrorPopup, setShowScanErrorPopup] = useState(false);
  const [pendingBypassBaleRef, setPendingBypassBaleRef] = useState<string | null>(null);
  const [pendingBypassOverloadRef, setPendingBypassOverloadRef] = useState<string | null>(null);
  const [ignoreProforma, setIgnoreProforma] = useState(false);
  const [showFinalizeDialog, setShowFinalizeDialog] = useState(false);
  const [finalizeDate, setFinalizeDate] = useState(toIsoLocalDate(new Date()));
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());
  const [viewMode, setViewMode] = useState<"detailed" | "condensed">("detailed");
  const [lastScannedRef, setLastScannedRef] = useState<ScannedBale | null>(null);
  const [showLastScannedPopup, setShowLastScannedPopup] = useState(false);
  const [showImportDialog, setShowImportDialog] = useState(false);
  const [importMode, setImportMode] = useState<"articleCode" | "refNumber">("articleCode");
  const [importPreview, setImportPreview] = useState<Array<{ articleCode: string; qty: number }>>([]);
  const [importRefNumbers, setImportRefNumbers] = useState<string[]>([]);
  const [showPendingWarning, setShowPendingWarning] = useState(false);
  const [pendingOrders, setPendingOrders] = useState<
    Array<{ id: number; invoiceNumber: string | null; status: string; totalQtyBales: number }>
  >([]);
  const [baleToDelete, setBaleToDelete] = useState<{ id: number; baleReference: string } | null>(null);
  const [showEmptyContainerConfirm, setShowEmptyContainerConfirm] = useState(false);
  const [showRemovalLog, setShowRemovalLog] = useState(false);
  const [selectedProformaId, setSelectedProformaId] = useState<string>("");
  const scannerRef = useRef<HTMLInputElement>(null);
  const importFileRef = useRef<HTMLInputElement>(null);
  const ignoreProformaRef = useRef(false);
  const scanSubmissionInFlightRef = useRef(false);
  const scheduleFlashReset = useScanFlashReset();

  const toggleIgnoreProforma = useCallback(() => {
    const enabled = !ignoreProformaRef.current;
    // Update the ref synchronously so a hardware scanner that fires immediately
    // after the click cannot submit with the previous render's toggle value.
    ignoreProformaRef.current = enabled;
    setIgnoreProforma(enabled);
    setPendingBypassBaleRef(null);
    setPendingBypassOverloadRef(null);
    setTimeout(() => scannerRef.current?.focus(), 0);
  }, []);

  // Never carry an exception or the global membership toggle into a different loading/location.
  useEffect(() => {
    ignoreProformaRef.current = false;
    setIgnoreProforma(false);
    setPendingBypassBaleRef(null);
    setPendingBypassOverloadRef(null);
  }, [orderId, selectedLocationId]);

  const customerId = selectedCustomerId ? parseInt(selectedCustomerId) : null;

  // Keep the active order synchronized with the URL. Navigating from
  // ?orderId=<old> back to the plain /new route must clear the old loading;
  // otherwise the same mounted page silently keeps scanning into the old order.
  useEffect(() => {
    const params = new URLSearchParams(search);
    const resumeOrderId = params.get("orderId");
    if (!resumeOrderId) {
      setOrderId(null);
      setIsResuming(false);
      setSelectedCustomerId("");
      setSelectedLocationId("");
      setSelectedProformaId("");
      setLoadingNote("");
      setLastScannedRef(null);
      setPendingBypassBaleRef(null);
      setPendingBypassOverloadRef(null);
      scanSubmissionInFlightRef.current = false;
      return;
    }

    const id = parseInt(resumeOrderId);
    if (!isNaN(id)) {
      setOrderId(id);
      setIsResuming(true);
    }
  }, [search]);

  const { data: customers = [] } = useQuery<Customer[]>({
    queryKey: [API.factory.customers.path],
  });

  const { data: warehouseLocations } = useQuery<Location[]>({
    queryKey: [API.locations.list.path],
  });

  const existingLoading = !!orderId || !!new URLSearchParams(search).get("orderId");
  const operational = useFactoryOperationalLocations(
    warehouseLocations,
    selectedLocationId,
    setSelectedLocationId,
    !existingLoading
  );
  const locations = existingLoading ? (warehouseLocations ?? []) : operational.options;

  const { data: proformas = [] } = useLoadingCustomer(customerId);

  // All starred (active) proformas for this customer
  const activeProformas = useMemo(() => proformas.filter((p) => p.isActive), [proformas]);

  // Auto-select when there's exactly one starred proforma; clear when customer changes
  useEffect(() => {
    if (orderId) return;
    if (activeProformas.length === 1) {
      setSelectedProformaId(String(activeProformas[0].id));
    } else {
      setSelectedProformaId("");
    }
  }, [activeProformas, orderId]);

  const { data: orderDetail } = useQuery<OrderDetail>({
    queryKey: [API.factory.customerOrders.path, orderId],
    queryFn: createQueryFn({ continuationFromOrderId, orderId, t }),
    enabled: !!orderId,
    staleTime: 15_000,
  });
  return {
    toast,
    navigate,
    language,
    tr,
    modeApiRequest,
    recordChanges,
    canCreateLoading,
    selectedCustomerId,
    setSelectedCustomerId,
    selectedLocationId,
    setSelectedLocationId,
    orderDate,
    orderId,
    setOrderId,
    isResuming,
    setIsResuming,
    loadingNote,
    setLoadingNote,
    scanCode,
    setScanCode,
    scanFlash,
    setScanFlash,
    cameraScanFeedback,
    setCameraScanFeedback,
    showScanSuccessPopup,
    setShowScanSuccessPopup,
    showScanErrorPopup,
    setShowScanErrorPopup,
    pendingBypassBaleRef,
    setPendingBypassBaleRef,
    pendingBypassOverloadRef,
    setPendingBypassOverloadRef,
    ignoreProforma,
    showFinalizeDialog,
    setShowFinalizeDialog,
    finalizeDate,
    setFinalizeDate,
    expandedGroups,
    setExpandedGroups,
    viewMode,
    setViewMode,
    lastScannedRef,
    setLastScannedRef,
    showLastScannedPopup,
    setShowLastScannedPopup,
    showImportDialog,
    setShowImportDialog,
    importMode,
    setImportMode,
    importPreview,
    setImportPreview,
    importRefNumbers,
    setImportRefNumbers,
    showPendingWarning,
    setShowPendingWarning,
    pendingOrders,
    setPendingOrders,
    baleToDelete,
    setBaleToDelete,
    showEmptyContainerConfirm,
    setShowEmptyContainerConfirm,
    showRemovalLog,
    setShowRemovalLog,
    selectedProformaId,
    setSelectedProformaId,
    scannerRef,
    importFileRef,
    ignoreProformaRef,
    scanSubmissionInFlightRef,
    scheduleFlashReset,
    toggleIgnoreProforma,
    customerId,
    customers,
    locations,
    proformas,
    activeProformas,
    orderDetail,
  };
}

function useLoadingCustomer(customerId: number | null) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  return useQuery<Proforma[]>({
    queryKey: [`/api/factory/customer-proformas?customerId=${customerId}&profile=summary`],
    queryFn: async () => {
      const res = await fetch(`/api/factory/customer-proformas?customerId=${customerId}&profile=summary`, {
        credentials: "include",
      });
      if (!res.ok) throw new Error(t("factory-loading.failedToFetchProformas"));
      return res.json();
    },
    enabled: !!customerId,
    staleTime: 5 * 60000,
    gcTime: 30 * 60000,
  });
}

type ScannedBale = {
  baleReference: string;
  baleName: string;
  articleCode: string;
};

function createQueryFn({
  continuationFromOrderId,
  orderId,
  t,
}: {
  continuationFromOrderId: string | null;
  orderId: number | null;
  t: typeof factoryLoadingText;
}) {
  return async () => {
    const effectiveContinuationFromOrderId = continuationFromOrderId || String(orderId);
    const continuationQuery = `?continuationFromOrderId=${effectiveContinuationFromOrderId}`;
    const res = await fetch(`/api/factory/customer-orders/${orderId}${continuationQuery}`, {
      credentials: "include",
    });
    if (!res.ok) throw new Error(t("factory-loading.failedToFetchOrder"));
    return res.json();
  };
}
