// The shop's stock-level report: its dialog, the hidden print template and the print action.
import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useReactToPrint } from "react-to-print";
import { locationInventoryLightUrl } from "@/api/inventoryApi";
import { toIsoLocalDate } from "@/lib/format/dates";
import type { APIInventoryItem, Location, PosStockPrintRow } from "../pos-components/posTypes";
import type { LocationStockReportDialogProps } from "../pos-components/LocationStockReportDialog";
import type { PosWhatsAppSend } from "../hooks/usePosWhatsApp";
import type { PosStockPrintTemplateProps } from "../pos-components/POSDialogs";

export function usePosStockReport(input: {
  activeLocation: Location | null;
  /** An edited receipt's shop, used until the active shop is known. */
  editLocationId?: number | null;
  /** The receipt dialog also offers the stock send, so the rows load while it is open. */
  receiptOpen: boolean;
  canSendWhatsApp: boolean;
  stockWhatsApp: PosWhatsAppSend<string>;
}) {
  const { activeLocation } = input;
  const [open, setOpen] = useState(false);
  const printRef = useRef<HTMLDivElement>(null);

  // Stock inventory — use the exact compact query key shared by other item/qty
  // consumers. `select` shapes the view without creating a second network cache.
  const printLocationId = activeLocation?.id ?? input.editLocationId ?? null;
  const stockInventoryUrl = printLocationId ? locationInventoryLightUrl(printLocationId) : null;
  const { data: rows = [], isLoading } = useQuery<APIInventoryItem[], Error, PosStockPrintRow[]>({
    queryKey: stockInventoryUrl ? [stockInventoryUrl] : [],
    enabled: (input.receiptOpen || open) && !!stockInventoryUrl,
    select: (items) =>
      items.map((item) => ({
        stockItemName: item.stockItemName,
        stockItemCode: item.stockItemCode,
        stock: parseFloat(item.quantity),
      })),
  });

  const print = useReactToPrint({
    contentRef: printRef,
    documentTitle: `STK_${(activeLocation?.name || "Location").replace(/\s+/g, "_")}_${toIsoLocalDate(new Date())}`,
  });

  const dialogProps: LocationStockReportDialogProps = {
    showStockPrompt: open,
    setShowStockPrompt: setOpen,
    activeLocation,
    stockInventoryLoading: isLoading,
    stockInventory: rows,
    canSendWhatsApp: input.canSendWhatsApp,
    handleSendWhatsAppReport: input.stockWhatsApp.send,
    sendingWhatsApp: input.stockWhatsApp.sending,
    handleStockPrint: print,
  };
  const templateProps: PosStockPrintTemplateProps = { printRef, activeLocation, rows };
  return { open: () => setOpen(true), dialogProps, templateProps };
}
