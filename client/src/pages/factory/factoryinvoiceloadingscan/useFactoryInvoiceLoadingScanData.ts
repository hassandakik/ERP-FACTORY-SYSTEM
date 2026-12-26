// Extracted from ./useFactoryInvoiceLoadingScanState.ts
import { visibleTabInterval } from "@/lib/queryPolicies";
import { useMutation, useQuery } from "@tanstack/react-query";
import type { CameraScanFeedback } from "@/components/MobileBarcodeScanner";
import { useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useLocation, useRoute } from "wouter";
import { useEscapeToParent } from "@/hooks/use-escape-to-parent";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { useCallback, useEffect, useRef, useState } from "react";
import type { LoadingSummaryResponse } from "./types";
import { downloadFromUrl, exportFileName } from "@/lib/exportFile";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog } from "@/i18n/catalog/factory-loading";
import { saveErrorToast } from "@/lib/saveErrorToast";

class LoadingSummaryError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
  }
}

async function readLoadingSummary(url: string): Promise<LoadingSummaryResponse> {
  const res = await fetch(url, { credentials: "include" });
  if (!res.ok) throw new LoadingSummaryError((await res.json()).message, res.status);
  return res.json();
}

/** One retry for a dropped or failed read. A missing invoice stays missing, so it is reported at once. */
const retryLoadingSummary = (failures: number, error: Error) =>
  failures < 1 && !(error instanceof LoadingSummaryError && error.status === 404);

export function useFactoryInvoiceLoadingScanData() {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  const [, navigate] = useLocation();
  const [, params] = useRoute("/factory/invoices/:id/loading-scan");
  const invoiceId = params?.id ? parseInt(params.id) : null;
  const { toast } = useToast();
  const exportSessionExcel = async () => {
    try {
      await downloadFromUrl(`/api/factory/invoice-loading-sessions/${activeSessionId}/export/excel`, {
        fileName: exportFileName(`loading session ${activeSessionId}`, "xlsx"),
      });
    } catch (error) {
      toast({
        title: t("factory-loading.exportFailed"),
        description: error instanceof Error ? error.message : t("factory-loading.pleaseTryAgain"),
        variant: "destructive",
      });
    }
  };
  const { language } = useApplicationLanguage();
  const { formatDisplayDate } = useDateFormat();
  useEscapeToParent(`/factory/sales/invoices/${invoiceId}`);

  const [activeSessionId, setActiveSessionId] = useState<number | null>(null);
  const [showStartForm, setShowStartForm] = useState(false);

  const lsKey = `loading-scan-form-${invoiceId}`;
  const savedForm = (() => {
    try {
      return JSON.parse(localStorage.getItem(lsKey) || "{}");
    } catch {
      return {};
    }
  })();
  const [truckNo, setTruckNo] = useState<string>(savedForm.truckNo ?? "");
  const [driverName, setDriverName] = useState<string>(savedForm.driverName ?? "");
  const [notes, setNotes] = useState<string>(savedForm.notes ?? "");

  const autosaveForm = useCallback(
    (updates: { truckNo?: string; driverName?: string; notes?: string }) => {
      try {
        const current = (() => {
          try {
            return JSON.parse(localStorage.getItem(lsKey) || "{}");
          } catch {
            return {};
          }
        })();
        localStorage.setItem(lsKey, JSON.stringify({ ...current, ...updates }));
      } catch {
        // Storage is unavailable in private mode and can throw on quota; the value is a convenience, not state we need.
      }
    },
    [lsKey]
  );

  const [scanInput, setScanInput] = useState("");
  const [scanFlash, setScanFlash] = useState<"success" | "error" | null>(null);
  const [scanMessage, setScanMessage] = useState("");
  const [cameraScanFeedback, setCameraScanFeedback] = useState<CameraScanFeedback | null>(null);
  const scanRef = useRef<HTMLInputElement>(null);

  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);
  const [completeDialogOpen, setCompleteDialogOpen] = useState(false);
  const [baleRefLine, setBaleRefLine] = useState<{ code: string; name: string } | null>(null);
  const [viewSessionId, setViewSessionId] = useState<number | null>(null);

  const summaryUrl = `/api/factory/invoices/${invoiceId}/loading-summary`;
  const {
    data: summary,
    dataUpdatedAt,
    isLoading,
    isError,
    error,
  } = useQuery<LoadingSummaryResponse>({
    queryKey: [summaryUrl, activeSessionId],
    queryFn: () => readLoadingSummary(`${summaryUrl}?sessionId=${activeSessionId ?? "open"}`),
    enabled: !!invoiceId,
    refetchInterval: visibleTabInterval(10_000),
    retry: retryLoadingSummary,
  });

  useEffect(() => {
    if (!summary || activeSessionId) return;
    const openSession = summary.sessions.find((s) => s.status === "OPEN");
    if (openSession) {
      const sessionKey = [summaryUrl, openSession.id];
      // This answer already details the open session, so resuming it needs no second request.
      if (summary.currentSessionId === openSession.id && !queryClient.getQueryData(sessionKey))
        queryClient.setQueryData(sessionKey, summary, { updatedAt: dataUpdatedAt });
      setActiveSessionId(openSession.id);
    }
  }, [activeSessionId, dataUpdatedAt, summary, summaryUrl]);

  useEffect(() => {
    if (activeSessionId && scanRef.current) {
      scanRef.current.focus();
    }
  }, [activeSessionId, summary?.currentSessionBales?.length]);

  const flashFeedback = useCallback((type: "success" | "error", msg: string) => {
    setScanFlash(type);
    setScanMessage(msg);
    setTimeout(() => setScanFlash(null), 1800);
  }, []);

  const createSessionMutation = useMutation({
    mutationFn: createSessionRequest({ invoiceId, truckNo, driverName, notes }),
    onSuccess: (data) => {
      setActiveSessionId(data.session.id);
      setShowStartForm(false);
      void queryClient.invalidateQueries({ queryKey: [`/api/factory/invoices/${invoiceId}/loading-summary`] });
      toast({
        title: t("factory-loading.sessionStarted"),
        description: t("factory-loading.loadingSessionIsNow", { id: String(data.session.id) }),
      });
    },
    onError: saveErrorToast(toast, { title: t("factory-loading.saveFailed") }),
  });
  return {
    navigate,
    invoiceId,
    toast,
    exportSessionExcel,
    language,
    formatDisplayDate,
    activeSessionId,
    setActiveSessionId,
    showStartForm,
    setShowStartForm,
    truckNo,
    setTruckNo,
    driverName,
    setDriverName,
    notes,
    setNotes,
    autosaveForm,
    scanInput,
    setScanInput,
    scanFlash,
    scanMessage,
    cameraScanFeedback,
    setCameraScanFeedback,
    scanRef,
    cancelDialogOpen,
    setCancelDialogOpen,
    completeDialogOpen,
    setCompleteDialogOpen,
    baleRefLine,
    setBaleRefLine,
    viewSessionId,
    setViewSessionId,
    summary,
    isLoading,
    isError,
    error,
    flashFeedback,
    createSessionMutation,
  };
}

function createSessionRequest({
  invoiceId,
  truckNo,
  driverName,
  notes,
}: {
  invoiceId: number | null;
  truckNo: string;
  driverName: string;
  notes: string;
}) {
  return async () => {
    const res = await apiRequest("POST", `/api/factory/invoices/${invoiceId}/loading-sessions`, {
      truckNo: truckNo || undefined,
      driverName: driverName || undefined,
      notes: notes || undefined,
    });
    return res.json();
  };
}
