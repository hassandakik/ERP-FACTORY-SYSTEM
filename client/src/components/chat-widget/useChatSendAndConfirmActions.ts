// Extracted from ./useChatActions.ts
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import {
  ChatResponse,
  VoucherDraft,
  StockAdjustmentDraft,
  StockTransferDraft,
  StockItemDraft,
  PriceUpdateDraft,
  FilePatchDraft,
  PushResult,
  VoucherSearchResult,
  AccountQueryResult,
  VerifyContainerDraft,
  DataQueryResult,
} from "./chatWidgetTypes";
import { applyChatResponse, confirmStockTransferDraft, confirmVoucherDraft } from "./chatResponseDrafts";

export interface ChatActionsState {
  sessionId: string;
  location: string;
  sessionReadFiles: string[];
  setMessage: (msg: string) => void;
  setLastUsedProvider: (p: string | null) => void;
  setSuggestions: (s: string[]) => void;
  setPendingVoucher: (v: VoucherDraft | null) => void;
  setPendingStockAdj: React.Dispatch<React.SetStateAction<StockAdjustmentDraft | null>>;
  setPendingStockTransfer: React.Dispatch<React.SetStateAction<StockTransferDraft | null>>;
  setPendingStockTransferBatch: (v: StockTransferDraft[] | null) => void;
  setVoucherSearchResults: React.Dispatch<React.SetStateAction<VoucherSearchResult[] | null>>;
  setPendingStockItem: React.Dispatch<React.SetStateAction<StockItemDraft | null>>;
  setPendingPriceUpdate: React.Dispatch<React.SetStateAction<PriceUpdateDraft | null>>;
  setAccountQueryResult: React.Dispatch<React.SetStateAction<AccountQueryResult | null>>;
  setVerifyContainerDraft: React.Dispatch<React.SetStateAction<VerifyContainerDraft | null>>;
  setDataQueryResult: React.Dispatch<React.SetStateAction<DataQueryResult | null>>;
  setPendingFilePatches: (v: FilePatchDraft[]) => void;
  setAppliedPatchFiles: (fn: (prev: Set<string>) => Set<string>) => void;
  setPerFilePushResult: (fn: (prev: Record<string, PushResult>) => Record<string, PushResult>) => void;
  setSessionReadFiles: (fn: (prev: string[]) => string[]) => void;
  refetchHistory: () => void;
  pendingFilePatches: FilePatchDraft[];
  appliedPatchFiles: Set<string>;
}

export function useChatSendAndConfirmActions(state: ChatActionsState) {
  const queryClient = useQueryClient();
  const {
    sessionId,
    location,
    sessionReadFiles,
    setPendingVoucher,
    setPendingStockAdj,
    setPendingStockTransfer,
    setPendingStockItem,
    setPendingPriceUpdate,
    setAppliedPatchFiles,
    setPerFilePushResult,
    pendingFilePatches,
    appliedPatchFiles,
  } = state;

  const sendMutation = useMutation({
    mutationFn: async (msg: string) => {
      const response = await apiRequest(
        "POST",
        "/api/chatbot/message",
        {
          message: msg,
          sessionId,
          pageContext: { currentRoute: location },
          sessionReadFiles: sessionReadFiles.length > 0 ? sessionReadFiles : undefined,
        },
        false,
        120000
      );
      return response.json() as Promise<ChatResponse>;
    },
    onSuccess: (data) => applyChatResponse(data, state),
  });

  const send = (message: string) => sendMutation.mutate(message);
  const handleConfirmVoucher = (edited: VoucherDraft) =>
    confirmVoucherDraft(edited, sessionId, setPendingVoucher, send);
  const handleConfirmStockTransfer = (resolved: StockTransferDraft) =>
    confirmStockTransferDraft(resolved, sessionId, setPendingStockTransfer, send);

  return {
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
  };
}
