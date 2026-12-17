// Extracted from ./ChatWidgetModel.ts
import { useState, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation } from "wouter";
import {
  ChatStatus,
  ChatMessage,
  VoucherDraft,
  StockAdjustmentDraft,
  StockTransferDraft,
  StockItemDraft,
  PriceUpdateDraft,
  POImportDraft,
  POImportResult,
  FilePatchDraft,
  PushResult,
  VoucherSearchResult,
  AccountQueryResult,
  VerifyContainerDraft,
  DataQueryResult,
} from "./chat-widget/chatWidgetTypes";
import { useChatActions } from "./chat-widget/useChatActions";
import { voidAsync } from "@/lib/voidAsync";

export function useChatWidgetState() {
  const [isOpen, setIsOpen] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [hasNewSinceMinimized, setHasNewSinceMinimized] = useState(false);
  const prevHistoryLenRef = useRef(0);
  const [message, setMessage] = useState("");
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [feedbackGiven, setFeedbackGiven] = useState<Record<number, "positive" | "negative">>({});
  const [sessionId, setSessionId] = useState(() => {
    const stored = localStorage.getItem("erp_chat_session");
    if (stored) return stored;
    const newId = `session_${Date.now()}_${crypto.randomUUID()}`;
    localStorage.setItem("erp_chat_session", newId);
    return newId;
  });
  const [showAlerts, setShowAlerts] = useState(true);
  const [pendingVoucher, setPendingVoucher] = useState<VoucherDraft | null>(null);
  const [voucherSubmitting, setVoucherSubmitting] = useState(false);
  const [pendingStockAdj, setPendingStockAdj] = useState<StockAdjustmentDraft | null>(null);
  const [stockAdjSubmitting, setStockAdjSubmitting] = useState(false);
  const [voucherSearchResults, setVoucherSearchResults] = useState<VoucherSearchResult[] | null>(null);
  const [pendingStockItem, setPendingStockItem] = useState<StockItemDraft | null>(null);
  const [stockItemSubmitting, setStockItemSubmitting] = useState(false);
  const [pendingPriceUpdate, setPendingPriceUpdate] = useState<PriceUpdateDraft | null>(null);
  const [priceUpdateSubmitting, setPriceUpdateSubmitting] = useState(false);
  const [accountQueryResult, setAccountQueryResult] = useState<AccountQueryResult | null>(null);
  const [poDraft, setPoDraft] = useState<POImportDraft | null>(null);
  const [poDraftUploading, setPoDraftUploading] = useState(false);
  const [poDraftSubmitting, setPoDraftSubmitting] = useState(false);
  const [poDraftResult, setPoDraftResult] = useState<POImportResult | null>(null);
  const [poDraftError, setPoDraftError] = useState<string | null>(null);
  const [verifyContainerDraft, setVerifyContainerDraft] = useState<VerifyContainerDraft | null>(null);
  const [dataQueryResult, setDataQueryResult] = useState<DataQueryResult | null>(null);
  const [pendingStockTransfer, setPendingStockTransfer] = useState<StockTransferDraft | null>(null);
  const [pendingStockTransferBatch, setPendingStockTransferBatch] = useState<StockTransferDraft[] | null>(null);
  const [stockTransferSubmitting, setStockTransferSubmitting] = useState(false);
  const [lastUsedProvider, setLastUsedProvider] = useState<string | null>(null);
  const [pendingFilePatches, setPendingFilePatches] = useState<FilePatchDraft[]>([]);
  const [patchApplying, setPatchApplying] = useState<string | null>(null);
  const [appliedPatchFiles, setAppliedPatchFiles] = useState<Set<string>>(new Set());
  const [gitPushing, setGitPushing] = useState(false);
  const [perFilePushResult, setPerFilePushResult] = useState<Record<string, PushResult>>({});
  const [sessionReadFiles, setSessionReadFiles] = useState<string[]>([]);
  const [showSessionFiles, setShowSessionFiles] = useState(false);
  const [location] = useLocation();

  const scrollAreaRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const queryClient = useQueryClient();

  const { data: status } = useQuery<ChatStatus>({
    queryKey: ["/api/chatbot/status"],
  });

  const { data: history = [], refetch: refetchHistory } = useQuery<ChatMessage[]>({
    queryKey: [`/api/chatbot/history/${sessionId}`],
    enabled: isOpen && status?.enabled && status?.hasApiKey,
  });

  const {
    sendMutation,
    handleConfirmVoucher: _handleConfirmVoucher,
    handleConfirmStockTransfer: _handleConfirmStockTransfer,
    handleConfirmStockAdj: _handleConfirmStockAdj,
    handleConfirmStockItem: _handleConfirmStockItem,
    handleConfirmPriceUpdate: _handleConfirmPriceUpdate,
    handleApplyPatch: _handleApplyPatch,
    handleApplyAllPatches,
    handleGitPush: _handleGitPush,
  } = useChatActions({
    sessionId,
    location,
    sessionReadFiles,
    setMessage,
    setLastUsedProvider,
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
    setAppliedPatchFiles: (fn) => setAppliedPatchFiles(fn),
    setPerFilePushResult: (fn) => setPerFilePushResult(fn),
    setSessionReadFiles,
    refetchHistory: voidAsync(refetchHistory),
    pendingFilePatches,
    appliedPatchFiles,
  });
  return {
    isOpen,
    setIsOpen,
    isMinimized,
    setIsMinimized,
    isFullscreen,
    setIsFullscreen,
    hasNewSinceMinimized,
    setHasNewSinceMinimized,
    prevHistoryLenRef,
    message,
    setMessage,
    suggestions,
    setSuggestions,
    feedbackGiven,
    setFeedbackGiven,
    sessionId,
    setSessionId,
    showAlerts,
    setShowAlerts,
    pendingVoucher,
    setPendingVoucher,
    voucherSubmitting,
    setVoucherSubmitting,
    pendingStockAdj,
    setPendingStockAdj,
    stockAdjSubmitting,
    setStockAdjSubmitting,
    voucherSearchResults,
    setVoucherSearchResults,
    pendingStockItem,
    setPendingStockItem,
    stockItemSubmitting,
    setStockItemSubmitting,
    pendingPriceUpdate,
    setPendingPriceUpdate,
    priceUpdateSubmitting,
    setPriceUpdateSubmitting,
    accountQueryResult,
    setAccountQueryResult,
    poDraft,
    setPoDraft,
    poDraftUploading,
    setPoDraftUploading,
    poDraftSubmitting,
    setPoDraftSubmitting,
    poDraftResult,
    setPoDraftResult,
    poDraftError,
    setPoDraftError,
    verifyContainerDraft,
    setVerifyContainerDraft,
    dataQueryResult,
    setDataQueryResult,
    pendingStockTransfer,
    setPendingStockTransfer,
    pendingStockTransferBatch,
    setPendingStockTransferBatch,
    stockTransferSubmitting,
    setStockTransferSubmitting,
    lastUsedProvider,
    pendingFilePatches,
    setPendingFilePatches,
    patchApplying,
    setPatchApplying,
    appliedPatchFiles,
    setAppliedPatchFiles,
    gitPushing,
    setGitPushing,
    perFilePushResult,
    setPerFilePushResult,
    sessionReadFiles,
    setSessionReadFiles,
    showSessionFiles,
    setShowSessionFiles,
    location,
    scrollAreaRef,
    inputRef,
    fileInputRef,
    queryClient,
    status,
    history,
    sendMutation,
    _handleConfirmVoucher,
    _handleConfirmStockTransfer,
    _handleConfirmStockAdj,
    _handleConfirmStockItem,
    _handleConfirmPriceUpdate,
    _handleApplyPatch,
    handleApplyAllPatches,
    _handleGitPush,
  };
}
