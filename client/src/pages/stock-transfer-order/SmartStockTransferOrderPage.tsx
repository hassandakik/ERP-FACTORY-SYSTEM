import { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import SmartTransferGeneratorDialog from "@/components/stock-transfer/SmartTransferGeneratorDialog";
import type { SmartPreviewOrderItem } from "@/components/stock-transfer/smartTransferPreviewUi";
import BaseStockTransferOrder from "./StockTransferOrder.tsx";
import { confirmAction } from "@/components/ConfirmHost";
import { voidAsync } from "@/lib/voidAsync";
import { clientLog } from "@/lib/clientLog";
import { useCompany } from "@/contexts/CompanyContext";
import { DRAFT_KEY, hasRestorableStockTransferDraft, stockTransferDraftKey } from "../stocktransferorder/utils";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockTransferOrderCatalog, stockTransferOrderText } from "@/i18n/catalog/stock-transfer-order";

const SOURCE_STORAGE_KEY = "stockTransferOrder_selectedLocations";
const AUTO_RESTORE_KEY = "stockTransferOrder_smart_auto_restore";

type SmartPreviewImport = {
  destinationLocationId: number;
  sourceLocationIds: number[];
  orderItems: SmartPreviewOrderItem[];
};

/** Records the import for smart-transfer feedback; a tracking failure never blocks the order import. */
async function recordSmartFeedbackImport(payload: SmartPreviewImport): Promise<string | null> {
  let feedbackSessionId: string | null = null;
  try {
    const feedbackResponse = await fetch("/api/stock-transfers/smart-feedback/import", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        destinationLocationId: payload.destinationLocationId,
        sourceLocationIds: payload.sourceLocationIds,
        items: payload.orderItems,
      }),
    });
    if (feedbackResponse.ok) {
      const feedback = await feedbackResponse.json();
      feedbackSessionId = typeof feedback?.sessionId === "string" ? feedback.sessionId : null;
    }
  } catch (error) {
    clientLog.warn("[SmartTransferFeedback] Import tracking failed; continuing with the order import.", error);
  }
  return feedbackSessionId;
}

/** Store a smart preview as this company's draft and reload the order form to restore it. */
async function importSmartPreview(payload: SmartPreviewImport, draftKey: string | null) {
  if (!draftKey) return;
  const existingDraft = localStorage.getItem(draftKey) ?? localStorage.getItem(DRAFT_KEY);
  if (hasRestorableStockTransferDraft(existingDraft)) {
    const replace = await confirmAction({
      title: stockTransferOrderText("stock-transfer-order.importingThisSmartPreview"),
    });
    if (!replace) return;
  }

  const feedbackSessionId = await recordSmartFeedbackImport(payload);

  localStorage.setItem(SOURCE_STORAGE_KEY, JSON.stringify(payload.sourceLocationIds));
  localStorage.setItem(
    draftKey,
    JSON.stringify({
      destinationLocationId: payload.destinationLocationId,
      orderItems: payload.orderItems,
      transferDate: new Date().toISOString(),
      isOptional: true,
      savedAt: new Date().toISOString(),
      generatedBy: "smart-multi-source-transfer",
      smartFeedbackSessionId: feedbackSessionId,
    })
  );
  localStorage.removeItem(DRAFT_KEY);
  sessionStorage.setItem(AUTO_RESTORE_KEY, "1");
  // Preserve (or inject) tab=transferorder so that if the dialog was opened
  // from the Vouchers page (/vouchers), reloading doesn't fall back to the
  // default Payment tab.
  const url = new URL(window.location.href);
  url.searchParams.set("tab", "transferorder");
  window.location.href = url.toString();
}

/**
 * Adds the Phase 5 smart generator to the established StockTransferOrder page
 * without duplicating or rewriting that large editor. The approved preview is
 * imported through the editor's own autosave/restore contract, so all normal
 * validation, editing, exporting and optional-voucher creation remain in one
 * place.
 */
// Phones show it as a plain button after the order: floating, it sat on the order's action bar
// and partly off-screen (round-3 audit).
const smartGenerateClasses =
  "fixed bottom-5 end-5 z-40 h-9 rounded-lg border-border/70 bg-background/90 px-3 text-xs font-medium text-muted-foreground shadow-xs backdrop-blur-sm transition-colors hover:bg-accent hover:text-foreground max-sm:static max-sm:mt-3 max-sm:mb-28 max-sm:w-full";

export default function SmartStockTransferOrderPage() {
  const { t } = useModuleTranslation(stockTransferOrderCatalog);
  const [generatorOpen, setGeneratorOpen] = useState(false);
  const { selectedCompany } = useCompany();
  const draftKey = stockTransferDraftKey(selectedCompany?.id);
  const isEditingExistingVoucher = new URLSearchParams(window.location.search).has("edit");

  useEffect(() => {
    if (sessionStorage.getItem(AUTO_RESTORE_KEY) !== "1") return;
    sessionStorage.removeItem(AUTO_RESTORE_KEY);

    let attempts = 0;
    const timer = window.setInterval(() => {
      attempts += 1;
      const restoreButton = document.querySelector<HTMLButtonElement>('[data-testid="button-restore-draft"]');
      if (restoreButton) {
        window.clearInterval(timer);
        restoreButton.click();
        return;
      }
      if (attempts >= 80) window.clearInterval(timer);
    }, 50);

    return () => window.clearInterval(timer);
  }, []);

  const importPreview = (payload: SmartPreviewImport) => importSmartPreview(payload, draftKey);

  return (
    <>
      <BaseStockTransferOrder />

      {!isEditingExistingVoucher && (
        <>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className={smartGenerateClasses}
            onClick={() => setGeneratorOpen(true)}
            disabled={!draftKey}
            data-testid="button-open-smart-transfer-generator"
          >
            <Sparkles className="me-1.5 h-3.5 w-3.5" />
            {t("stock-transfer-order.smartGenerate")}
          </Button>
          <SmartTransferGeneratorDialog
            open={generatorOpen}
            onOpenChange={setGeneratorOpen}
            onImport={voidAsync(importPreview)}
          />
        </>
      )}
    </>
  );
}
