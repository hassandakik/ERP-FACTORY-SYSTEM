import { Sparkles, Loader2 } from "lucide-react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { VoucherConfirmCard, AccountQueryResultCard } from "./AccountVoucherCards";
import { StockTransferConfirmCard, VerifyContainerCard, DataQueryResultCard } from "./TransferContainerCards";
import {
  StockAdjustmentConfirmCard,
  VoucherSearchResultsCard,
  StockItemConfirmCard,
  PriceUpdateConfirmCard,
} from "./ConfirmCards";
import { POImportDraftCard } from "./POImportDraftCard";
import { ChatEmptyState } from "./ChatEmptyState";
import { ChatMessageBubble } from "./ChatMessageBubble";
import { ChatFilePatchDrafts } from "./ChatFilePatchDrafts";
import type { ChatMessageListProps } from "./ChatMessageListTypes";
import { ChatMessage } from "@/i18n/catalog/chat";

export function ChatMessageList({
  history,
  isPending,
  displaySuggestions,
  handleSuggestionClick,
  formatMsgTime,
  feedbackGiven,
  handleFeedback,
  lastUsedProvider,
  pendingVoucher,
  handleConfirmVoucher,
  setPendingVoucher,
  voucherSubmitting,
  pendingStockTransfer,
  handleConfirmStockTransfer,
  setPendingStockTransfer,
  stockTransferSubmitting,
  pendingStockTransferBatch,
  handleConfirmStockTransferBatchItem,
  handleDismissStockTransferBatchItem,
  pendingStockAdj,
  handleConfirmStockAdj,
  setPendingStockAdj,
  stockAdjSubmitting,
  voucherSearchResults,
  setVoucherSearchResults,
  pendingStockItem,
  handleConfirmStockItem,
  setPendingStockItem,
  stockItemSubmitting,
  pendingPriceUpdate,
  handleConfirmPriceUpdate,
  setPendingPriceUpdate,
  priceUpdateSubmitting,
  accountQueryResult,
  setAccountQueryResult,
  poDraft,
  handleConfirmPOImport,
  setPoDraft,
  poDraftSubmitting,
  poDraftResult,
  poDraftError,
  setPoDraftResult,
  setPoDraftError,
  verifyContainerDraft,
  setVerifyContainerDraft,
  dataQueryResult,
  setDataQueryResult,
  pendingFilePatches,
  setPendingFilePatches,
  appliedPatchFiles,
  setAppliedPatchFiles,
  patchApplying,
  handleApplyPatch,
  handleApplyAllPatches,
  handleGitPush,
  gitPushing,
  perFilePushResult,
  setPerFilePushResult,
  scrollAreaRef,
}: ChatMessageListProps) {
  const renderContainerVerification = () =>
    verifyContainerDraft &&
    !isPending && <VerifyContainerCard draft={verifyContainerDraft} onDismiss={() => setVerifyContainerDraft(null)} />;
  const renderVoucherSearch = () =>
    voucherSearchResults &&
    voucherSearchResults.length > 0 &&
    !isPending && (
      <VoucherSearchResultsCard results={voucherSearchResults} onDismiss={() => setVoucherSearchResults(null)} />
    );
  const renderPendingTransfer = () =>
    pendingStockTransferBatch &&
    pendingStockTransferBatch.length > 0 &&
    !isPending && (
      <div className="space-y-2">
        <PendingTransfersNote count={pendingStockTransferBatch.length} />
        {pendingStockTransferBatch.map((draft, idx) => (
          <StockTransferConfirmCard
            key={`${draft.sourceLocationId}-${draft.destinationLocationId}`}
            draft={draft}
            onConfirm={(resolved) => handleConfirmStockTransferBatchItem(idx, resolved)}
            onDismiss={() => handleDismissStockTransferBatchItem(idx)}
            isSubmitting={stockTransferSubmitting}
          />
        ))}
      </div>
    );
  const renderChatEmptyState = () =>
    history.length === 0 &&
    !isPending && (
      <ChatEmptyState displaySuggestions={displaySuggestions} handleSuggestionClick={handleSuggestionClick} />
    );
  const renderAccountQueryResultCard = () =>
    accountQueryResult &&
    !isPending && <AccountQueryResultCard result={accountQueryResult} onDismiss={() => setAccountQueryResult(null)} />;
  return (
    <ScrollArea ref={scrollAreaRef as React.RefObject<HTMLDivElement>} className="flex-1 px-4 py-3">
      {renderChatEmptyState()}
      <div className="space-y-5">
        {history.map((msg) => (
          <ChatMessageBubble
            key={msg.id}
            msg={msg}
            formatMsgTime={formatMsgTime}
            feedbackGiven={feedbackGiven}
            handleFeedback={handleFeedback}
            lastUsedProvider={lastUsedProvider}
            history={history}
          />
        ))}

        {renderPendingMessage(isPending)}

        {pendingVoucher && !isPending && (
          <VoucherConfirmCard
            draft={pendingVoucher}
            onConfirm={handleConfirmVoucher}
            onDismiss={() => setPendingVoucher(null)}
            isSubmitting={voucherSubmitting}
          />
        )}

        {pendingStockTransfer && !isPending && (
          <StockTransferConfirmCard
            draft={pendingStockTransfer}
            onConfirm={handleConfirmStockTransfer}
            onDismiss={() => setPendingStockTransfer(null)}
            isSubmitting={stockTransferSubmitting}
          />
        )}

        {renderPendingTransfer()}

        {pendingStockAdj && !isPending && (
          <StockAdjustmentConfirmCard
            draft={pendingStockAdj}
            onConfirm={handleConfirmStockAdj}
            onDismiss={() => setPendingStockAdj(null)}
            isSubmitting={stockAdjSubmitting}
          />
        )}

        {renderVoucherSearch()}

        {pendingStockItem && !isPending && (
          <StockItemConfirmCard
            draft={pendingStockItem}
            onConfirm={handleConfirmStockItem}
            onDismiss={() => setPendingStockItem(null)}
            isSubmitting={stockItemSubmitting}
          />
        )}

        {pendingPriceUpdate && !isPending && (
          <PriceUpdateConfirmCard
            draft={pendingPriceUpdate}
            onConfirm={handleConfirmPriceUpdate}
            onDismiss={() => setPendingPriceUpdate(null)}
            isSubmitting={priceUpdateSubmitting}
          />
        )}
        {renderAccountQueryResultCard()}

        {poDraft && (
          <POImportDraftCard
            draft={poDraft}
            onConfirm={handleConfirmPOImport}
            onDismiss={() => {
              setPoDraft(null);
              setPoDraftResult(null);
              setPoDraftError(null);
              setVerifyContainerDraft(null);
            }}
            isSubmitting={poDraftSubmitting}
            result={poDraftResult}
            importError={poDraftError}
          />
        )}

        {renderContainerVerification()}

        {dataQueryResult && !isPending && (
          <DataQueryResultCard result={dataQueryResult} onDismiss={() => setDataQueryResult(null)} />
        )}

        {pendingFilePatches.length > 0 && !isPending && (
          <ChatFilePatchDrafts
            pendingFilePatches={pendingFilePatches}
            setPendingFilePatches={setPendingFilePatches}
            setAppliedPatchFiles={setAppliedPatchFiles}
            setPerFilePushResult={setPerFilePushResult}
            handleApplyAllPatches={handleApplyAllPatches}
            patchApplying={patchApplying}
            appliedPatchFiles={appliedPatchFiles}
            handleApplyPatch={handleApplyPatch}
            handleGitPush={handleGitPush}
            gitPushing={gitPushing}
            perFilePushResult={perFilePushResult}
          />
        )}
      </div>
    </ScrollArea>
  );
}

function renderPendingMessage(isPending: boolean) {
  return (
    isPending && (
      <div className="flex gap-2.5 justify-start">
        <div className="shrink-0 h-7 w-7 rounded-full bg-blue-500 dark:bg-blue-600 flex items-center justify-center">
          <Sparkles className="h-3.5 w-3.5 text-white" />
        </div>
        <div className="bg-muted rounded-2xl rounded-ss-sm px-4 py-2.5">
          <div className="flex items-center gap-2">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span className="text-sm text-muted-foreground">
              <ChatMessage k="chat.thinking" />
            </span>
          </div>
        </div>
      </div>
    )
  );
}

function PendingTransfersNote({ count }: { count: number }) {
  return (
    <p className="text-xs text-muted-foreground px-1">
      {count} pending transfer draft{count > 1 ? "s" : ""} — review each below.
    </p>
  );
}
