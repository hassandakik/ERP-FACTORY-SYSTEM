// Extracted from ./ChatWidgetModel.ts
import { useEffect } from "react";
import {
  VoucherDraft,
  StockAdjustmentDraft,
  StockTransferDraft,
  StockItemDraft,
  PriceUpdateDraft,
  FilePatchDraft,
} from "./chat-widget/chatWidgetTypes";
import type { useChatWidgetState } from "./useChatWidgetState";

export function useChatWidgetConfirmHandlers({
  setVoucherSubmitting,
  _handleConfirmVoucher,
  setStockTransferSubmitting,
  _handleConfirmStockTransfer,
  setPendingStockTransferBatch,
  setStockAdjSubmitting,
  _handleConfirmStockAdj,
  setStockItemSubmitting,
  _handleConfirmStockItem,
  setPriceUpdateSubmitting,
  _handleConfirmPriceUpdate,
  setPatchApplying,
  _handleApplyPatch,
  setGitPushing,
  _handleGitPush,
  scrollAreaRef,
  history,
  sendMutation,
  isOpen,
  inputRef,
  isMinimized,
  prevHistoryLenRef,
  setHasNewSinceMinimized,
  setIsMinimized,
  setIsOpen,
  setMessage,
}: Pick<
  ReturnType<typeof useChatWidgetState>,
  | "setVoucherSubmitting"
  | "_handleConfirmVoucher"
  | "setStockTransferSubmitting"
  | "_handleConfirmStockTransfer"
  | "setPendingStockTransferBatch"
  | "setStockAdjSubmitting"
  | "_handleConfirmStockAdj"
  | "setStockItemSubmitting"
  | "_handleConfirmStockItem"
  | "setPriceUpdateSubmitting"
  | "_handleConfirmPriceUpdate"
  | "setPatchApplying"
  | "_handleApplyPatch"
  | "setGitPushing"
  | "_handleGitPush"
  | "scrollAreaRef"
  | "history"
  | "sendMutation"
  | "isOpen"
  | "inputRef"
  | "isMinimized"
  | "prevHistoryLenRef"
  | "setHasNewSinceMinimized"
  | "setIsMinimized"
  | "setIsOpen"
  | "setMessage"
>) {
  const handleConfirmVoucher = async (edited: VoucherDraft) => {
    setVoucherSubmitting(true);
    try {
      await _handleConfirmVoucher(edited);
    } finally {
      setVoucherSubmitting(false);
    }
  };
  const handleConfirmStockTransfer = async (resolved: StockTransferDraft) => {
    setStockTransferSubmitting(true);
    try {
      await _handleConfirmStockTransfer(resolved);
    } finally {
      setStockTransferSubmitting(false);
    }
  };
  // Multiple source drafts (e.g. "410 bales to Kolwezi from Hadi 1,2,3,4") render
  // as separate cards; confirming/dismissing one only removes that one entry.
  const handleConfirmStockTransferBatchItem = async (index: number, resolved: StockTransferDraft) => {
    setStockTransferSubmitting(true);
    try {
      if (!(await _handleConfirmStockTransfer(resolved))) return;
      setPendingStockTransferBatch((prev) => {
        if (!prev) return prev;
        const next = prev.filter((_, i) => i !== index);
        return next.length > 0 ? next : null;
      });
    } finally {
      setStockTransferSubmitting(false);
    }
  };
  const handleDismissStockTransferBatchItem = (index: number) => {
    setPendingStockTransferBatch((prev) => {
      if (!prev) return prev;
      const next = prev.filter((_, i) => i !== index);
      return next.length > 0 ? next : null;
    });
  };
  const handleConfirmStockAdj = async (resolved: StockAdjustmentDraft) => {
    setStockAdjSubmitting(true);
    try {
      await _handleConfirmStockAdj(resolved);
    } finally {
      setStockAdjSubmitting(false);
    }
  };
  const handleConfirmStockItem = async (resolved: StockItemDraft) => {
    setStockItemSubmitting(true);
    try {
      await _handleConfirmStockItem(resolved);
    } finally {
      setStockItemSubmitting(false);
    }
  };
  const handleConfirmPriceUpdate = async (resolved: PriceUpdateDraft) => {
    setPriceUpdateSubmitting(true);
    try {
      await _handleConfirmPriceUpdate(resolved);
    } finally {
      setPriceUpdateSubmitting(false);
    }
  };
  const handleApplyPatch = async (patch: FilePatchDraft) => {
    setPatchApplying(patch.filePath);
    try {
      await _handleApplyPatch(patch);
    } finally {
      setPatchApplying(null);
    }
  };
  const handleGitPush = async (filePath: string, commitMsg: string) => {
    setGitPushing(true);
    try {
      await _handleGitPush(filePath, commitMsg);
    } finally {
      setGitPushing(false);
    }
  };

  useEffect(() => {
    if (scrollAreaRef.current) {
      const sc = scrollAreaRef.current.querySelector("[data-radix-scroll-area-viewport]");
      if (sc) sc.scrollTop = sc.scrollHeight;
    }
  }, [history, sendMutation.isPending, scrollAreaRef]);

  useEffect(() => {
    if (isOpen && inputRef.current && !isMinimized) inputRef.current.focus();
  }, [isOpen, isMinimized, inputRef]);

  useEffect(() => {
    if (isMinimized && history.length > prevHistoryLenRef.current) {
      const last = history[history.length - 1];
      if (last?.role === "assistant") setHasNewSinceMinimized(true);
    }
    prevHistoryLenRef.current = history.length;
  }, [history, isMinimized, setHasNewSinceMinimized, prevHistoryLenRef]);

  const handleRestoreFromMinimized = () => {
    setIsMinimized(false);
    setHasNewSinceMinimized(false);
  };

  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      setIsOpen(true);
      setIsMinimized(false);
      if (detail?.prefill) {
        setMessage(detail.prefill);
        setTimeout(() => inputRef.current?.focus(), 80);
      }
    };
    window.addEventListener("openAIChat", handler);
    return () => window.removeEventListener("openAIChat", handler);
  }, [setIsOpen, setIsMinimized, setMessage, inputRef]);
  return {
    handleConfirmVoucher,
    handleConfirmStockTransfer,
    handleConfirmStockTransferBatchItem,
    handleDismissStockTransferBatchItem,
    handleConfirmStockAdj,
    handleConfirmStockItem,
    handleConfirmPriceUpdate,
    handleApplyPatch,
    handleGitPush,
    handleRestoreFromMinimized,
  };
}
