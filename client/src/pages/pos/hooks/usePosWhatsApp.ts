import { getErrorDetails } from "@shared/errorUtils";
import { useEffect, useMemo, useState } from "react";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import type { Location } from "../pos-components/posTypes";
import type { PosInvoiceWaStatus, PosStockWaStatus } from "../sale/posSaleContracts";
import { sendInvoicePdfWithRetry, sendStockPdfWithRetry } from "../utils/posPrintHelpers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog, posText } from "@/i18n/catalog/pos";

interface PosWhatsAppParams {
  activeLocation: Location | null;
  savedSale: { voucher?: { id?: number } } | null | undefined;
  toast: (opts: { title: string; description?: string; variant?: "destructive" | "default" }) => void;
}

/** One WhatsApp send (the invoice or the stock report) as a dialog shows it. */
export interface PosWhatsAppSend<Status extends string> {
  status: Status;
  sending: boolean;
  send: () => void;
}

/** The invoice and stock-report WhatsApp sends: manual buttons and the automatic send after a new sale. */
export function usePosWhatsApp({ activeLocation, savedSale, toast }: PosWhatsAppParams) {
  const { t } = useModuleTranslation(posCatalog);
  const [invoiceWaStatus, setInvoiceWaStatus] = useState<PosInvoiceWaStatus>("idle");
  const [stockWaStatus, setStockWaStatus] = useState<PosStockWaStatus>("idle");
  const [sendingInvoiceWhatsApp, setSendingInvoiceWhatsApp] = useState(false);
  const [sendingWhatsApp, setSendingWhatsApp] = useState(false);

  // Sending invoice/stock PDFs is a business action; read-only roles never send.
  const recordChanges = useExistingRecordChangeAccess();
  const access = useMemo(
    () => ({ allowed: recordChanges.allowed, reason: recordChanges.reason }),
    [recordChanges.allowed, recordChanges.reason]
  );
  const autoSend = usePosWhatsAppAutoSend({
    access,
    activeLocation,
    toast,
    setInvoiceWaStatus,
    setSendingInvoiceWhatsApp,
    setStockWaStatus,
  });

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

  /** After a new sale: queue the receipt and (3s later) the stock report to the shop's WhatsApp group. */
  const afterNewSale = (target: { voucherId: number; locationId: number } | null) => {
    if (target) {
      autoSend.queue(target);
      setStockWaStatus("sending");
    } else {
      setStockWaStatus("not_configured");
    }
  };

  const reset = () => {
    setStockWaStatus("idle");
    setInvoiceWaStatus("idle");
    autoSend.cancelStock();
  };

  const invoice: PosWhatsAppSend<PosInvoiceWaStatus> = {
    status: invoiceWaStatus,
    sending: sendingInvoiceWhatsApp,
    send: () => void handleSendInvoiceWhatsApp(),
  };
  const stock: PosWhatsAppSend<PosStockWaStatus> = {
    status: stockWaStatus,
    sending: sendingWhatsApp,
    send: () => void handleSendWhatsAppReport(),
  };
  return { invoice, stock, canSend: recordChanges.allowed, afterNewSale, reset };
}

type PosWhatsAppTarget = { voucherId: number; locationId: number };

/** The sends queued by a new sale: the receipt now, the stock report 3s later. */
function usePosWhatsAppAutoSend({
  access,
  activeLocation,
  toast,
  setInvoiceWaStatus,
  setSendingInvoiceWhatsApp,
  setStockWaStatus,
}: {
  access: { allowed: boolean; reason: string | null };
  activeLocation: Location | null;
  toast: PosWhatsAppParams["toast"];
  setInvoiceWaStatus: (status: PosInvoiceWaStatus) => void;
  setSendingInvoiceWhatsApp: (sending: boolean) => void;
  setStockWaStatus: (status: PosStockWaStatus) => void;
}) {
  const [pendingAutoSend, setPendingAutoSend] = useState<PosWhatsAppTarget | null>(null);
  const [pendingStockSend, setPendingStockSend] = useState(false);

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
    void doSend();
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
    void doSend();
  }, [access, activeLocation, pendingStockSend, setPendingStockSend, setStockWaStatus, toast]);

  return {
    queue: (target: PosWhatsAppTarget) => {
      setPendingAutoSend(target);
      setTimeout(() => setPendingStockSend(true), 3000);
    },
    cancelStock: () => setPendingStockSend(false),
  };
}
