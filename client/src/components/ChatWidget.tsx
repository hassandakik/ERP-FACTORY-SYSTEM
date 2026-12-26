import { MessageCircle, X, Circle, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";

import { useChatWidgetModel } from "./ChatWidgetModel";
import { ChatWidgetOpenPanel } from "./ChatWidgetOpenPanel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { chatCatalog } from "@/i18n/catalog/chat";

export function ChatWidget() {
  const { t } = useModuleTranslation(chatCatalog);
  const m = useChatWidgetModel();

  if (!m.status || !m.status.enabled || !m.status.hasApiKey) return null;

  const defaultSuggestions = [
    "Give me a business summary",
    "What items are low on stock?",
    "Show my top selling products",
    "What are my outstanding payments?",
  ];
  // Suggestion chips are only useful on a brand-new, empty chat — once the
  // user has sent a message, gotten a response, or has any pending
  // draft/card on screen, showing them again just wastes space.
  const resolvePendingVoucher = () =>
    m.history.length === 0 &&
    !m.pendingVoucher &&
    !m.pendingStockAdj &&
    !m.pendingStockTransfer &&
    !(m.pendingStockTransferBatch && m.pendingStockTransferBatch.length > 0) &&
    !m.pendingStockItem &&
    !m.pendingPriceUpdate &&
    !m.accountQueryResult &&
    !m.poDraft;
  const isChatEmpty =
    resolvePendingVoucher() && !m.verifyContainerDraft && !m.dataQueryResult && m.pendingFilePatches.length === 0;
  const displaySuggestions = isChatEmpty ? (m.suggestions.length > 0 ? m.suggestions : defaultSuggestions) : [];

  const formatMsgTime = (iso: string) => {
    try {
      return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    } catch {
      return "";
    }
  };

  const pageContext = (() => {
    const p = m.location;
    if (p.startsWith("/factory")) return "Factory";
    if (p.startsWith("/pos")) return "POS";
    if (p.startsWith("/properties")) return "Properties";
    if (p.startsWith("/inventory")) return "Inventory";
    if (p.startsWith("/accounts")) return "Accounts";
    if (p.startsWith("/reports")) return "Reports";
    if (p.startsWith("/customers")) return "Customers";
    if (p.startsWith("/suppliers")) return "Suppliers";
    if (p.startsWith("/vouchers")) return "Vouchers";
    return "Dashboard";
  })();

  const showFullscreen = m.isOpen && m.isFullscreen && !m.isMinimized;
  const renderChatWidgetOpenPanel = () => (
    <div
      className={cn("fixed z-50", showFullscreen ? "inset-0 flex items-center justify-center" : "bottom-4 end-4")}
      data-testid="chat-widget-container"
    >
      {!m.isOpen ? (
        <button
          onClick={() => m.setIsOpen(true)}
          data-testid="button-open-chat"
          className="group flex items-center gap-2 rounded-full bg-primary text-primary-foreground shadow-md
            px-3 py-2 opacity-30 hover:opacity-100
            transition-all duration-300 ease-in-out
            overflow-hidden max-w-9 hover:max-w-[160px]"
        >
          <MessageCircle className="h-4 w-4 shrink-0" />
          <span className="text-sm font-medium whitespace-nowrap opacity-0 group-hover:opacity-100 touch:opacity-100 transition-opacity duration-200 delay-100">
            {t("chat.aiAssistant")}
          </span>
        </button>
      ) : m.isMinimized ? (
        <div
          className="relative flex items-center gap-1 rounded-full bg-card border shadow-lg hover:shadow-xl transition-shadow ps-1 pe-1 py-1"
          data-testid="chat-minimized-bar"
        >
          <button
            type="button"
            onClick={m.handleRestoreFromMinimized}
            data-testid="button-restore-chat"
            title={t("chat.reopenChat")}
            className="flex items-center gap-3 rounded-full ps-2 pe-1 py-1"
          >
            <div className="h-8 w-8 rounded-full bg-blue-50 dark:bg-blue-900/40 flex items-center justify-center shrink-0">
              <Sparkles className="h-4 w-4 text-blue-500 dark:text-blue-400" />
            </div>
            <div className="text-start pe-1">
              <p className="text-sm font-medium leading-tight">{t("chat.erpAssistant")}</p>
              <NewResponseSection m={m} />
            </div>
          </button>
          {m.hasNewSinceMinimized && (
            <span
              className="absolute -top-1 -end-1 h-3 w-3 rounded-full bg-destructive border-2 border-background"
              data-testid="indicator-unread-chat"
            />
          )}
          <button
            type="button"
            onClick={() => {
              m.setIsOpen(false);
              m.setIsMinimized(false);
              m.setHasNewSinceMinimized(false);
            }}
            className="h-6 w-6 rounded-full flex items-center justify-center text-muted-foreground hover:bg-muted hover:text-foreground transition-colors shrink-0"
            data-testid="button-close-minimized-chat"
            title={t("chat.closeChat")}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : (
        <ChatWidgetOpenPanel
          m={m}
          pageContext={pageContext}
          displaySuggestions={displaySuggestions}
          formatMsgTime={formatMsgTime}
        />
      )}
    </div>
  );
  return renderChatWidgetOpenPanel();
}

function NewResponseSection({ m }: { m: ReturnType<typeof useChatWidgetModel> }) {
  const { t } = useModuleTranslation(chatCatalog);
  return (
    <div className="flex items-center gap-1.5">
      <Circle className="h-1.5 w-1.5 fill-green-500 text-success-soft-foreground" />
      <span className="text-xs text-muted-foreground">
        {m.hasNewSinceMinimized ? t("chat.newResponse") : t("chat.online")}
      </span>
    </div>
  );
}
