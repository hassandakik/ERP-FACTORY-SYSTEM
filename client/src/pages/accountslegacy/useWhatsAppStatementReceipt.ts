// Delivery-receipt polling for statements sent to WhatsApp, split out of
// ./useAccountsLegacyStatementSharing.ts. Checking a receipt never resends.
import { useEffect, useState } from "react";
import { apiRequest } from "@/lib/queryClient";
import { voidAsync } from "@/lib/voidAsync";
import type { useAccountsLegacyDialogsModel } from "./useAccountsLegacyDialogsModel";
import { accountsText } from "@/i18n/catalog/accounts";

export interface StatementReceipt {
  target: string;
  url: string;
  accountType: string;
  messageId: string;
  senderInstanceId: string;
}

type Toast = ReturnType<typeof useAccountsLegacyDialogsModel>["toast"];

/** Reports one receipt check; true when the delivery reached a final state. */
function reportReceiptResult(
  result: { deliveryStatus?: unknown },
  messageId: string,
  attempts: number,
  toast: Toast
): boolean {
  if (result.deliveryStatus === "delivered" || result.deliveryStatus === "read") {
    toast({ title: accountsText("accounts.whatsappStatement") });
    return true;
  }
  if (result.deliveryStatus === "failed" || result.deliveryStatus === "yellowCard") {
    toast({
      title: accountsText("accounts.whatsappDelivery"),
      description: accountsText("accounts.checkTheConfiguredGreenApi", { messageId }),
      variant: "destructive",
    });
    return true;
  }
  if (result.deliveryStatus === "sent" && attempts === 1) {
    toast({
      title: accountsText("accounts.statementSent"),
      description: accountsText("accounts.deliveryRecipientNot"),
    });
  }
  return false;
}

export function useWhatsAppStatementReceipt(waTargetKey: string, toast: Toast) {
  const [statementReceipt, setStatementReceipt] = useState<StatementReceipt | null>(null);
  useEffect(() => {
    if (!statementReceipt || statementReceipt.target !== waTargetKey) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    let attempts = 0;
    const check = async () => {
      if (cancelled) return;
      attempts++;
      try {
        const { url, accountType, messageId, senderInstanceId } = statementReceipt;
        const response = await apiRequest(
          "POST",
          url,
          { accountType, receipt: { messageId, senderInstanceId } },
          false,
          15_000
        );
        const result = await response.json();
        if (cancelled) return;
        if (reportReceiptResult(result, messageId, attempts, toast)) {
          setStatementReceipt(null);
          return;
        }
      } catch {
        // A failed receipt check never initiates another send.
      }
      if (cancelled) return;
      if (attempts >= 6) {
        toast({
          title: accountsText("accounts.whatsappDeliveryNot"),
          description: accountsText("accounts.checkGreenApiBeforeResending", { messageId: statementReceipt.messageId }),
        });
        setStatementReceipt(null);
        return;
      }
      timer = setTimeout(voidAsync(check), 20_000);
    };
    timer = setTimeout(voidAsync(check), 5_000);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [statementReceipt, waTargetKey, toast]);
  return setStatementReceipt;
}
