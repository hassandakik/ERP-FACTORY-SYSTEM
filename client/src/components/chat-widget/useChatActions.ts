import { chatText } from "@/i18n/catalog/chat";
import { getErrorDetails } from "@shared/errorUtils";
import { apiRequest } from "@/lib/queryClient";
import { StockAdjustmentDraft, StockItemDraft, PriceUpdateDraft, FilePatchDraft } from "./chatWidgetTypes";
import { useChatSendAndConfirmActions, type ChatActionsState } from "./useChatSendAndConfirmActions";
import { API } from "@/lib/api/endpoints";

const priceUpdatedMessage = (resolved: PriceUpdateDraft) =>
  chatText(resolved.followerCount > 0 ? "chat.priceCascadedMessage" : "chat.priceUpdatedMessage", {
    item: resolved.stockItemName,
    price: resolved.newPrice,
    location: resolved.locationName,
    count: resolved.followerCount,
  });

const adjustmentCreatedMessage = (resolved: StockAdjustmentDraft, adjType: string) =>
  chatText("chat.adjustmentCreatedMessage", {
    type: adjType,
    date: resolved.date,
    location: resolved.locationName,
  });

const stockItemCreatedMessage = (resolved: StockItemDraft) =>
  chatText("chat.stockItemCreatedMessage", {
    name: resolved.name,
    code: resolved.code,
    group: resolved.stockGroupName ?? "",
  });

export function useChatActions(state: ChatActionsState) {
  const {
    queryClient,
    setPendingStockAdj,
    setPendingStockItem,
    setPendingPriceUpdate,
    setPerFilePushResult,
    setAppliedPatchFiles,
    pendingFilePatches,
    appliedPatchFiles,
    sendMutation,
    handleConfirmVoucher,
    handleConfirmStockTransfer,
  } = useChatSendAndConfirmActions(state);

  const handleConfirmStockAdj = async (resolved: StockAdjustmentDraft) => {
    try {
      const hasP = resolved.items.some((i) => i.type === "PRODUCE");
      const hasC = resolved.items.some((i) => i.type === "CONSUME");
      const adjType = hasP && hasC ? "Mixed" : hasP ? "Production" : "Consumption";
      const voucherNumber = `AI-${Date.now()}`;
      // One request: the server creates the voucher with its adjustment.
      await apiRequest("POST", "/api/stock-adjustments", {
        voucher: {
          voucherNumber,
          voucherDate: resolved.date,
          description: resolved.notes || `${adjType} voucher`,
          optional: resolved.optional ?? false,
        },
        locationId: resolved.locationId,
        adjustmentType: adjType,
        notes: resolved.notes || "",
        items: resolved.items.map((i) => ({
          stockItemId: i.stockItemId,
          quantity: i.type === "CONSUME" ? -Math.abs(i.quantity) : Math.abs(i.quantity),
          rate: i.rate,
        })),
      });
      setPendingStockAdj(null);
      sendMutation.mutate(adjustmentCreatedMessage(resolved, adjType));
    } catch (err) {
      sendMutation.mutate(chatText("chat.adjustmentFailedMessage", { error: getErrorDetails(err).message }));
    }
  };

  const handleConfirmStockItem = async (resolved: StockItemDraft) => {
    if (!resolved.stockGroupId) return;
    try {
      await apiRequest("POST", API.stockItems.list.path, {
        name: resolved.name,
        code: resolved.code,
        uom: resolved.uom,
        stockGroupId: resolved.stockGroupId,
      });
      void queryClient.invalidateQueries({ queryKey: [API.stockItems.list.path] });
      void queryClient.invalidateQueries({ queryKey: [API.stockItems.light.path] });
      setPendingStockItem(null);
      sendMutation.mutate(stockItemCreatedMessage(resolved));
    } catch (err) {
      sendMutation.mutate(chatText("chat.stockItemFailedMessage", { error: getErrorDetails(err).message }));
    }
  };

  const handleConfirmPriceUpdate = async (resolved: PriceUpdateDraft) => {
    if (!resolved.locationId) return;
    try {
      await apiRequest("POST", `/api/stock-items/${resolved.stockItemId}/location-prices`, {
        locationId: resolved.locationId,
        sellingPrice: String(resolved.newPrice),
      });
      void queryClient.invalidateQueries({ queryKey: ["/api/pos/price-list-by-masters"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/pos/price-list"] });
      setPendingPriceUpdate(null);
      sendMutation.mutate(priceUpdatedMessage(resolved));
    } catch (err) {
      sendMutation.mutate(chatText("chat.priceFailedMessage", { error: getErrorDetails(err).message }));
    }
  };

  const handleApplyPatch = async (patch: FilePatchDraft) => {
    setPerFilePushResult((prev) => ({ ...prev }));
    try {
      await apiRequest("POST", "/api/chatbot/apply-patch", {
        filePath: patch.filePath,
        originalContent: patch.originalContent,
        newContent: patch.newContent,
        description: patch.description,
      });
      setAppliedPatchFiles((prev) => new Set([...prev, patch.filePath]));
    } catch (err) {
      sendMutation.mutate(chatText("chat.patchFailedMessage", { error: getErrorDetails(err).message }));
    }
  };

  const handleApplyAllPatches = async () => {
    for (const patch of pendingFilePatches) {
      if (appliedPatchFiles.has(patch.filePath)) continue;
      await handleApplyPatch(patch);
    }
  };

  const handleGitPush = async (filePath: string, commitMsg: string) => {
    setPerFilePushResult((prev) => ({ ...prev, [filePath]: { success: false } }));
    try {
      const res = await apiRequest("POST", "/api/chatbot/git-push", {
        files: [filePath],
        message: commitMsg,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setPerFilePushResult((prev) => ({
          ...prev,
          [filePath]: { success: false, error: data.error ?? data.message ?? "Unknown error" },
        }));
        return;
      }
      setPerFilePushResult((prev) => ({
        ...prev,
        [filePath]: { success: true, commitHash: data.commitHash, branch: data.branch },
      }));
    } catch (err) {
      setPerFilePushResult((prev) => ({
        ...prev,
        [filePath]: { success: false, error: getErrorDetails(err).message },
      }));
    }
  };

  return {
    sendMutation,
    handleConfirmVoucher,
    handleConfirmStockTransfer,
    handleConfirmStockAdj,
    handleConfirmStockItem,
    handleConfirmPriceUpdate,
    handleApplyPatch,
    handleApplyAllPatches,
    handleGitPush,
  };
}
