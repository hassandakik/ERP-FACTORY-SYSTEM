// Extracted from ./ChatWidget.tsx
import {
  X,
  Eraser,
  Maximize2,
  Minimize2,
  MinimizeIcon,
  Circle,
  Sparkles,
  ChevronDown,
  ChevronRight,
  FileCode,
  Package,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { AlertsDigest } from "./chat-widget/AlertsDigest";
import { ChatMessageList } from "./chat-widget/ChatMessageList";
import { ChatWidgetInput } from "./chat-widget/ChatWidgetInput";
import type { useChatWidgetModel } from "./ChatWidgetModel";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { chatCatalog } from "@/i18n/catalog/chat";

export function ChatWidgetOpenPanel({
  m,
  pageContext,
  displaySuggestions,
  formatMsgTime,
}: {
  m: ReturnType<typeof useChatWidgetModel>;
  pageContext:
    | "Factory"
    | "POS"
    | "Properties"
    | "Inventory"
    | "Accounts"
    | "Reports"
    | "Customers"
    | "Suppliers"
    | "Vouchers"
    | "Dashboard";
  displaySuggestions: string[];
  formatMsgTime: (iso: string) => string;
}) {
  const { t, tNode } = useModuleTranslation(chatCatalog);
  return (
    <Card
      className={cn(
        "shadow-[0_8px_30px_rgba(0,0,0,0.12)] dark:shadow-[0_8px_30px_rgba(0,0,0,0.4)] transition-all duration-200 flex flex-col overflow-hidden",
        m.isFullscreen
          ? "w-screen h-dvh sm:w-[90vw] sm:h-[90dvh] sm:max-w-6xl rounded-none sm:rounded-3xl"
          : "w-[calc(100vw-24px)] h-[calc(100dvh-24px)] sm:w-[580px] sm:h-[80vh] sm:max-h-[760px] rounded-3xl"
      )}
    >
      <CardHeader className="flex flex-row items-center justify-between gap-2 py-4 px-5 border-b shrink-0">
        <div className="flex items-center gap-3">
          <div className="h-8 w-8 rounded-full bg-blue-50 dark:bg-blue-900/40 flex items-center justify-center">
            <Sparkles className="h-4 w-4 text-blue-500 dark:text-blue-400" />
          </div>
          <ErpAssistantSection />
        </div>
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 rounded-full"
            onClick={voidAsync(m.handleClearChat)}
            title={t("chat.clearChat")}
            data-testid="button-clear-chat"
          >
            <Eraser className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 rounded-full"
            onClick={() => m.setIsFullscreen(!m.isFullscreen)}
            title={m.isFullscreen ? t("chat.exitFullscreen") : t("chat.fullscreen")}
            data-testid="button-fullscreen-chat"
          >
            {m.isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 rounded-full"
            onClick={() => m.setIsMinimized(true)}
            title={t("chat.minimize")}
            data-testid="button-minimize-chat"
          >
            <MinimizeIcon className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 rounded-full"
            onClick={() => m.setIsOpen(false)}
            title={t("chat.close")}
            data-testid="button-close-chat"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      </CardHeader>

      <div className="px-5 pt-2.5 pb-1 bg-background shrink-0">
        <Badge variant="info" className="border font-medium px-2 py-0.5 flex items-center gap-1.5 w-fit text-[11px]">
          <Package className="h-3 w-3" />
          {tNode("chat.context", { pageContext })}
        </Badge>
      </div>

      <CardContent className="p-0 flex flex-col flex-1 overflow-hidden">
        {m.showAlerts && (
          <AlertsDigest
            onClose={() => m.setShowAlerts(false)}
            onPrefill={(text) => {
              m.setMessage(text);
              m.inputRef.current?.focus();
            }}
          />
        )}

        <ChatMessageList
          history={m.history}
          isPending={m.sendMutation.isPending}
          displaySuggestions={displaySuggestions}
          handleSuggestionClick={(s) => m.handleSend(s)}
          formatMsgTime={formatMsgTime}
          feedbackGiven={m.feedbackGiven}
          handleFeedback={voidAsync(m.handleFeedback)}
          lastUsedProvider={m.lastUsedProvider}
          pendingVoucher={m.pendingVoucher}
          handleConfirmVoucher={voidAsync(m.handleConfirmVoucher)}
          setPendingVoucher={m.setPendingVoucher}
          voucherSubmitting={m.voucherSubmitting}
          pendingStockTransfer={m.pendingStockTransfer}
          handleConfirmStockTransfer={voidAsync(m.handleConfirmStockTransfer)}
          setPendingStockTransfer={m.setPendingStockTransfer}
          stockTransferSubmitting={m.stockTransferSubmitting}
          pendingStockTransferBatch={m.pendingStockTransferBatch}
          handleConfirmStockTransferBatchItem={voidAsync(m.handleConfirmStockTransferBatchItem)}
          handleDismissStockTransferBatchItem={m.handleDismissStockTransferBatchItem}
          pendingStockAdj={m.pendingStockAdj}
          handleConfirmStockAdj={voidAsync(m.handleConfirmStockAdj)}
          setPendingStockAdj={m.setPendingStockAdj}
          stockAdjSubmitting={m.stockAdjSubmitting}
          voucherSearchResults={m.voucherSearchResults}
          setVoucherSearchResults={m.setVoucherSearchResults}
          pendingStockItem={m.pendingStockItem}
          handleConfirmStockItem={voidAsync(m.handleConfirmStockItem)}
          setPendingStockItem={m.setPendingStockItem}
          stockItemSubmitting={m.stockItemSubmitting}
          pendingPriceUpdate={m.pendingPriceUpdate}
          handleConfirmPriceUpdate={voidAsync(m.handleConfirmPriceUpdate)}
          setPendingPriceUpdate={m.setPendingPriceUpdate}
          priceUpdateSubmitting={m.priceUpdateSubmitting}
          accountQueryResult={m.accountQueryResult}
          setAccountQueryResult={m.setAccountQueryResult}
          poDraft={m.poDraft}
          handleConfirmPOImport={voidAsync(m.handleConfirmPOImport)}
          setPoDraft={m.setPoDraft}
          poDraftSubmitting={m.poDraftSubmitting}
          poDraftResult={m.poDraftResult}
          poDraftError={m.poDraftError}
          setPoDraftResult={m.setPoDraftResult}
          setPoDraftError={m.setPoDraftError}
          verifyContainerDraft={m.verifyContainerDraft}
          setVerifyContainerDraft={m.setVerifyContainerDraft}
          dataQueryResult={m.dataQueryResult}
          setDataQueryResult={m.setDataQueryResult}
          pendingFilePatches={m.pendingFilePatches}
          setPendingFilePatches={m.setPendingFilePatches}
          appliedPatchFiles={m.appliedPatchFiles}
          setAppliedPatchFiles={m.setAppliedPatchFiles}
          patchApplying={m.patchApplying}
          handleApplyPatch={voidAsync(m.handleApplyPatch)}
          handleApplyAllPatches={voidAsync(m.handleApplyAllPatches)}
          handleGitPush={voidAsync(m.handleGitPush)}
          gitPushing={m.gitPushing}
          perFilePushResult={m.perFilePushResult}
          setPerFilePushResult={m.setPerFilePushResult}
          scrollAreaRef={m.scrollAreaRef}
        />

        {m.sessionReadFiles.length > 0 && (
          <div className="px-4 pb-1 border-b border-border/40">
            <button
              className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors mb-1"
              onClick={() => m.setShowSessionFiles((v) => !v)}
            >
              {m.showSessionFiles ? (
                <ChevronDown className="h-3 w-3" />
              ) : (
                <ChevronRight className="h-3 w-3 rtl:-scale-x-100" />
              )}
              <FileCode className="h-3 w-3" />
              {tNode("chat.filesReadSession", { count: m.sessionReadFiles.length })}
            </button>
            {m.showSessionFiles && (
              <div className="flex flex-wrap gap-1 pb-1">
                {m.sessionReadFiles.map((fp) => (
                  <span
                    key={fp}
                    className="inline-flex items-center gap-1 text-[11px] font-mono bg-muted rounded-sm px-1.5 py-0.5 text-muted-foreground"
                  >
                    <FileCode className="h-2.5 w-2.5 shrink-0" />
                    {fp.replace(/^.*\//, "")}
                  </span>
                ))}
                <button
                  className="text-[11px] text-muted-foreground/60 hover:text-muted-foreground transition-colors px-1"
                  onClick={() => {
                    m.setSessionReadFiles([]);
                    m.setShowSessionFiles(false);
                  }}
                >
                  {t("chat.clear")}
                </button>
              </div>
            )}
          </div>
        )}

        <ChatWidgetInput
          fileInputRef={m.fileInputRef}
          handleFileSelect={voidAsync(m.handleFileSelect)}
          poDraftUploading={m.poDraftUploading}
          isPending={m.sendMutation.isPending}
          inputRef={m.inputRef}
          message={m.message}
          setMessage={m.setMessage}
          handleKeyDown={m.handleKeyDown}
          handleSend={m.handleSend}
          isError={m.sendMutation.isError}
        />
      </CardContent>
    </Card>
  );
}

function ErpAssistantSection() {
  const { t } = useModuleTranslation(chatCatalog);
  return (
    <div>
      <CardTitle className="text-sm font-medium">{t("chat.erpAssistant")}</CardTitle>
      <div className="flex items-center gap-1.5 mt-0.5">
        <Circle className="h-1.5 w-1.5 fill-green-500 text-success-soft-foreground" />
        <p className="text-xs text-muted-foreground">{t("chat.online")}</p>
      </div>
    </div>
  );
}
