// Extracted from ./ChatMessageList.tsx
import {
  ChatMessage,
  VoucherDraft,
  StockTransferDraft,
  StockAdjustmentDraft,
  VoucherSearchResult,
  StockItemDraft,
  PriceUpdateDraft,
  AccountQueryResult,
  POImportDraft,
  POImportResult,
  VerifyContainerDraft,
  DataQueryResult,
  FilePatchDraft,
  PushResult,
} from "./chatWidgetTypes";

export interface ChatMessageListProps {
  history: ChatMessage[];
  isPending: boolean;
  displaySuggestions: string[];
  handleSuggestionClick: (suggestion: string) => void;
  formatMsgTime: (iso: string) => string;
  feedbackGiven: Record<number, "positive" | "negative">;
  handleFeedback: (messageId: number, type: "positive" | "negative") => void;
  lastUsedProvider: string | null;
  pendingVoucher: VoucherDraft | null;
  handleConfirmVoucher: (edited: VoucherDraft) => void;
  setPendingVoucher: (v: VoucherDraft | null) => void;
  voucherSubmitting: boolean;
  pendingStockTransfer: StockTransferDraft | null;
  handleConfirmStockTransfer: (resolved: StockTransferDraft) => void;
  setPendingStockTransfer: (v: StockTransferDraft | null) => void;
  stockTransferSubmitting: boolean;
  pendingStockTransferBatch: StockTransferDraft[] | null;
  handleConfirmStockTransferBatchItem: (index: number, resolved: StockTransferDraft) => void;
  handleDismissStockTransferBatchItem: (index: number) => void;
  pendingStockAdj: StockAdjustmentDraft | null;
  handleConfirmStockAdj: (resolved: StockAdjustmentDraft) => void;
  setPendingStockAdj: (v: StockAdjustmentDraft | null) => void;
  stockAdjSubmitting: boolean;
  voucherSearchResults: VoucherSearchResult[] | null;
  setVoucherSearchResults: (v: VoucherSearchResult[] | null) => void;
  pendingStockItem: StockItemDraft | null;
  handleConfirmStockItem: (resolved: StockItemDraft) => void;
  setPendingStockItem: (v: StockItemDraft | null) => void;
  stockItemSubmitting: boolean;
  pendingPriceUpdate: PriceUpdateDraft | null;
  handleConfirmPriceUpdate: (resolved: PriceUpdateDraft) => void;
  setPendingPriceUpdate: (v: PriceUpdateDraft | null) => void;
  priceUpdateSubmitting: boolean;
  accountQueryResult: AccountQueryResult | null;
  setAccountQueryResult: (v: AccountQueryResult | null) => void;
  poDraft: POImportDraft | null;
  handleConfirmPOImport: (resolved: unknown) => void;
  setPoDraft: (v: POImportDraft | null) => void;
  poDraftSubmitting: boolean;
  poDraftResult: POImportResult | null;
  poDraftError: string | null;
  setPoDraftResult: (v: POImportResult | null) => void;
  setPoDraftError: (v: string | null) => void;
  verifyContainerDraft: VerifyContainerDraft | null;
  setVerifyContainerDraft: (v: VerifyContainerDraft | null) => void;
  dataQueryResult: DataQueryResult | null;
  setDataQueryResult: (v: DataQueryResult | null) => void;
  pendingFilePatches: FilePatchDraft[];
  setPendingFilePatches: (v: FilePatchDraft[]) => void;
  appliedPatchFiles: Set<string>;
  setAppliedPatchFiles: (v: Set<string>) => void;
  patchApplying: string | null;
  handleApplyPatch: (patch: FilePatchDraft) => void;
  handleApplyAllPatches: () => void;
  handleGitPush: (filePath: string, commitMsg: string) => void;
  gitPushing: boolean;
  perFilePushResult: Record<string, PushResult>;
  setPerFilePushResult: (v: Record<string, PushResult>) => void;
  scrollAreaRef: React.RefObject<HTMLDivElement | null>;
}
