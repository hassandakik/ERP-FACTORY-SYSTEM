import { getErrorDetails } from "@shared/errorUtils";
import { useEffect, useMemo } from "react";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import type { Location } from "../pos-components/posTypes";
import { sendInvoicePdfWithRetry, sendStockPdfWithRetry } from "../utils/posPrintHelpers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog, posText } from "@/i18n/catalog/pos";

interface PosWhatsAppParams {
  pendingAutoSend: { voucherId: number; locationId: number } | null;
  setPendingAutoSend: (val: { voucherId: number; locationId: number } | null) => void;
  pendingStockSend: boolean;
  setPendingStockSend: (val: boolean) => void;
  activeLocation: Location | null;
  savedSale: { voucher?: { id?: number } } | null | undefined;
  setInvoiceWaStatus: (s: "idle" | "sending" | "sent" | "failed") => void;
  setStockWaStatus: (s: "idle" | "sending" | "sent" | "failed" | "not_configured") => void;
  setSendingInvoiceWhatsApp: (v: boolean) => void;
  setSendingWhatsApp: (v: boolean) => void;
  toast: (opts: { title: string; description?: string; variant?: "destructive" | "default" }) => void;
}

export function usePosWhatsApp({
  pendingAutoSend,
  setPendingAutoSend,
  pendingStockSend,
  setPendingStockSend,
  activeLocation,
  savedSale,
  setInvoiceWaStatus,
  setStockWaStatus,
  setSendingInvoiceWhatsApp,
  setSendingWhatsApp,
  toast,
}: PosWhatsAppParams) {
  const { t } = useModuleTranslation(posCatalog);

  // Sending invoice/stock PDFs is a business action; read-only roles never send.
  const recordChanges = useExistingRecordChangeAccess();
  const access = useMemo(
    () => ({ allowed: recordChanges.allowed, reason: recordChanges.reason }),
    [recordChanges.allowed, recordChanges.reason]
  );
  // Deferred WhatsApp invoice auto-send after sale saved
  useEffect(() => {
    if (!pendingAutoSend) return;
    const data = pendingAutoSend;
    setPendingAutoSend(null);
    const doSend = async () => {
      setSendingInvoiceWhatsApp(true);
      setInvoiceWaStatus("sending");
      try {
        const result = await sendInvoicePdfWithRetry(data.voucherId, data.locationId, {
          access,
          onAttempt: (n) => {
            if (n > 1)
              toast({
                title: posText("pos.usePosWhatsApp.retrying"),
                description: posText("pos.usePosWhatsApp.whatsappInvoiceSendAttempt3", { n: String(n) }),
              });
          },
        });
        if (!result.ok) {
          setInvoiceWaStatus("failed");
          toast({ title: posText("pos.usePosWhatsApp.whatsapp"), description: result.message, variant: "destructive" });
        } else {
          setInvoiceWaStatus("sent");
        }
      } catch (e) {
        setInvoiceWaStatus("failed");
        toast({
          title: posText("pos.usePosWhatsApp.whatsapp"),
          description: getErrorDetails(e).message || "Could not send invoice.",
          variant: "destructive",
        });
      } finally {
        setSendingInvoiceWhatsApp(false);
      }
    };
    doSend();
  }, [access, pendingAutoSend, setInvoiceWaStatus, setPendingAutoSend, setSendingInvoiceWhatsApp, toast]);

  // Deferred WhatsApp stock auto-send after sale saved
  useEffect(() => {
    if (!pendingStockSend || !activeLocation?.id) return;
    setPendingStockSend(false);
    setStockWaStatus("sending");
    const doSend = async () => {
      try {
        const result = await sendStockPdfWithRetry(activeLocation.id, {
          access,
          onAttempt: (n) => {
            if (n > 1)
              toast({
                title: posText("pos.usePosWhatsApp.retrying"),
                description: posText("pos.usePosWhatsApp.whatsappStockSendAttempt3", { n: String(n) }),
              });
          },
        });
        if (!result.ok) throw new Error(result.message);
        setStockWaStatus("sent");
        toast({
          title: posText("pos.usePosWhatsApp.stockSent"),
          description: posText("pos.usePosWhatsApp.stockReportSentToWhatsappGroup"),
        });
      } catch (e) {
        setStockWaStatus("failed");
        toast({
          title: posText("pos.usePosWhatsApp.stockSendFailed"),
          description: getErrorDetails(e).message || "Could not send stock report.",
          variant: "destructive",
        });
      }
    };
    doSend();
  }, [access, activeLocation, pendingStockSend, setPendingStockSend, setStockWaStatus, toast]);

  // ISSUE 4: Real invoice WhatsApp send
  const handleSendInvoiceWhatsApp = async () => {
    const vId = savedSale?.voucher?.id;
    const locId = activeLocation?.id;
    if (!vId || !locId) {
      toast({
        title: t("pos.usePosWhatsApp.notReady"),
        description: t("pos.usePosWhatsApp.noSavedInvoiceToSend"),
        variant: "destructive",
      });
      return;
    }
    setSendingInvoiceWhatsApp(true);
    setInvoiceWaStatus("sending");
    try {
      const result = await sendInvoicePdfWithRetry(vId, locId, {
        access,
        onAttempt: (n) => {
          if (n > 1)
            toast({
              title: t("pos.usePosWhatsApp.retrying"),
              description: t("pos.usePosWhatsApp.whatsappInvoiceSendAttempt3", { n: String(n) }),
            });
        },
      });
      if (!result.ok) {
        setInvoiceWaStatus("failed");
        toast({ title: t("pos.usePosWhatsApp.failedToSend"), description: result.message, variant: "destructive" });
      } else {
        setInvoiceWaStatus("sent");
        toast({ title: t("pos.usePosWhatsApp.sent"), description: t("pos.usePosWhatsApp.invoiceSentToWhatsappGroup") });
      }
    } catch (e) {
      setInvoiceWaStatus("failed");
      toast({
        title: t("pos.usePosWhatsApp.sendFailed"),
        description: getErrorDetails(e).message || "Could not reach the server.",
        variant: "destructive",
      });
    } finally {
      setSendingInvoiceWhatsApp(false);
    }
  };

  // ISSUE 5: Real stock WhatsApp send
  const handleSendWhatsAppReport = async () => {
    if (!activeLocation?.id) {
      toast({
        title: t("pos.usePosWhatsApp.noLocation"),
        description: t("pos.usePosWhatsApp.noActiveLocationSelected"),
        variant: "destructive",
      });
      return;
    }
    setSendingWhatsApp(true);
    setStockWaStatus("sending");
    try {
      const result = await sendStockPdfWithRetry(activeLocation.id, {
        access,
        onAttempt: (n) => {
          if (n > 1)
            toast({
              title: t("pos.usePosWhatsApp.retrying"),
              description: t("pos.usePosWhatsApp.whatsappStockSendAttempt3", { n: String(n) }),
            });
        },
      });
      if (!result.ok) throw new Error(result.message);
      setStockWaStatus("sent");
      toast({
        title: t("pos.usePosWhatsApp.sent"),
        description: t("pos.usePosWhatsApp.stockReportSentToWhatsappGroup"),
      });
    } catch (e) {
      setStockWaStatus("failed");
      toast({
        title: t("pos.usePosWhatsApp.failedToSend"),
        description: getErrorDetails(e).message || "WhatsApp send failed.",
        variant: "destructive",
      });
    } finally {
      setSendingWhatsApp(false);
    }
  };

  return { handleSendInvoiceWhatsApp, handleSendWhatsAppReport, canSendWhatsApp: recordChanges.allowed };
}
