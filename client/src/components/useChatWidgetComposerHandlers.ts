import { errorToast } from "@/lib/errorToast";
// Extracted from ./ChatWidgetModel.ts
import { toast } from "@/hooks/use-toast";
import { getErrorDetails } from "@shared/errorUtils";
import { POImportDraft, POImportResult } from "./chat-widget/chatWidgetTypes";
import { confirmAction } from "@/components/ConfirmHost";
import type { useChatWidgetState } from "./useChatWidgetState";
import { chatText } from "@/i18n/catalog/chat";

export function useChatWidgetComposerHandlers({
  message,
  sendMutation,
  setMessage,
  setFeedbackGiven,
  setPoDraftUploading,
  setPoDraft,
  setPoDraftResult,
  setPoDraftError,
  setPoDraftSubmitting,
  pendingVoucher,
  pendingStockAdj,
  pendingStockTransfer,
  pendingStockTransferBatch,
  pendingStockItem,
  pendingPriceUpdate,
  poDraft,
  pendingFilePatches,
  queryClient,
  sessionId,
  setSessionId,
  setSessionReadFiles,
  setShowSessionFiles,
  setSuggestions,
  setPendingVoucher,
  setPendingStockAdj,
  setPendingStockTransfer,
  setPendingStockTransferBatch,
  setVoucherSearchResults,
  setPendingStockItem,
  setPendingPriceUpdate,
  setAccountQueryResult,
  setVerifyContainerDraft,
  setDataQueryResult,
  setPendingFilePatches,
  setAppliedPatchFiles,
  setPerFilePushResult,
  setShowAlerts,
}: Pick<
  ReturnType<typeof useChatWidgetState>,
  | "message"
  | "sendMutation"
  | "setMessage"
  | "setFeedbackGiven"
  | "setPoDraftUploading"
  | "setPoDraft"
  | "setPoDraftResult"
  | "setPoDraftError"
  | "setPoDraftSubmitting"
  | "pendingVoucher"
  | "pendingStockAdj"
  | "pendingStockTransfer"
  | "pendingStockTransferBatch"
  | "pendingStockItem"
  | "pendingPriceUpdate"
  | "poDraft"
  | "pendingFilePatches"
  | "queryClient"
  | "sessionId"
  | "setSessionId"
  | "setSessionReadFiles"
  | "setShowSessionFiles"
  | "setSuggestions"
  | "setPendingVoucher"
  | "setPendingStockAdj"
  | "setPendingStockTransfer"
  | "setPendingStockTransferBatch"
  | "setVoucherSearchResults"
  | "setPendingStockItem"
  | "setPendingPriceUpdate"
  | "setAccountQueryResult"
  | "setVerifyContainerDraft"
  | "setDataQueryResult"
  | "setPendingFilePatches"
  | "setAppliedPatchFiles"
  | "setPerFilePushResult"
  | "setShowAlerts"
>) {
  const handleSend = (msg?: string) => {
    const textToSend = msg || message.trim();
    if (!textToSend || sendMutation.isPending) return;
    sendMutation.mutate(textToSend);
    if (!msg) setMessage("");
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleFeedback = async (messageId: number, type: "positive" | "negative") => {
    setFeedbackGiven((prev) => ({ ...prev, [messageId]: type }));
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";
    setPoDraftUploading(true);
    setPoDraft(null);
    setPoDraftResult(null);
    setPoDraftError(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const resp = await fetch("/api/chatbot/parse-po-file", {
        method: "POST",
        body: formData,
        credentials: "include",
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.message || "Failed to parse file");
      setPoDraft(data as POImportDraft);
    } catch (err) {
      toast(errorToast(chatText("chat.couldNotParseFile"), getErrorDetails(err).message));
    } finally {
      setPoDraftUploading(false);
    }
  };

  const handleConfirmPOImport = async (resolved: unknown) => {
    setPoDraftSubmitting(true);
    setPoDraftError(null);
    try {
      let submission = resolved;
      const parsed = resolved as { currency?: string; importDate?: string; exchangeRate?: string };
      if (parsed && String(parsed.currency).toUpperCase() === "ZMW") {
        if (!parsed.importDate) throw new Error("A dated native Kwacha purchase is required.");
        // Resolve the approved rate at confirmation, never infer a current
        // exchange rate or silently multiply Kwacha as dollars.
        const lookup = await fetch(
          `/api/exchange-rates/latest?fromCurrency=USD&toCurrency=ZMW&asOf=${encodeURIComponent(parsed.importDate)}`,
          { credentials: "include" }
        );
        if (!lookup.ok) throw new Error("Could not verify the approved USD/ZMW rate.");
        const rate = (await lookup.json()) as { rate?: string } | null;
        if (!rate?.rate) throw new Error("An approved historical USD/ZMW rate is required for this purchase.");
        submission = { ...parsed, exchangeRate: rate.rate };
      }
      const resp = await fetch("/api/chatbot/confirm-po-import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(submission),
        credentials: "include",
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.message || "Import failed");
      setPoDraftResult(data as POImportResult);
    } catch (err) {
      setPoDraftError(getErrorDetails(err).message);
    } finally {
      setPoDraftSubmitting(false);
    }
  };

  const hasPendingDrafts = Boolean(
    pendingVoucher ||
    pendingStockAdj ||
    pendingStockTransfer ||
    (pendingStockTransferBatch && pendingStockTransferBatch.length > 0) ||
    pendingStockItem ||
    pendingPriceUpdate ||
    poDraft ||
    pendingFilePatches.length > 0
  );

  const handleClearChat = async () => {
    if (
      hasPendingDrafts &&
      !(await confirmAction({
        title: "You have a pending action that hasn't been confirmed yet. Clear chat and discard it?",
        tone: "destructive",
      }))
    ) {
      return;
    }
    handleNewChat();
  };

  const handleNewChat = () => {
    const newSessionId = `session_${Date.now()}_${crypto.randomUUID()}`;
    localStorage.setItem("erp_chat_session", newSessionId);
    queryClient.removeQueries({ queryKey: [`/api/chatbot/history/${sessionId}`] });
    setSessionId(newSessionId);
    setSessionReadFiles([]);
    setShowSessionFiles(false);
    setSuggestions([]);
    setFeedbackGiven({});
    setPendingVoucher(null);
    setPendingStockAdj(null);
    setPendingStockTransfer(null);
    setPendingStockTransferBatch(null);
    setVoucherSearchResults(null);
    setPendingStockItem(null);
    setPendingPriceUpdate(null);
    setAccountQueryResult(null);
    setPoDraft(null);
    setPoDraftResult(null);
    setPoDraftError(null);
    setVerifyContainerDraft(null);
    setDataQueryResult(null);
    setPendingFilePatches([]);
    setAppliedPatchFiles(new Set());
    setPerFilePushResult({});
    setShowAlerts(true);
  };
  return { handleSend, handleKeyDown, handleFeedback, handleFileSelect, handleConfirmPOImport, handleClearChat };
}
