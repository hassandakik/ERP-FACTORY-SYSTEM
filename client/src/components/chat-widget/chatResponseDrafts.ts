// Extracted from ./useChatSendAndConfirmActions.ts
import { getErrorDetails } from "@shared/errorUtils";
import { apiRequest } from "@/lib/queryClient";
import type { ChatResponse, StockTransferDraft, VoucherDraft } from "./chatWidgetTypes";
import type { ChatActionsState } from "./useChatSendAndConfirmActions";
import { chatText } from "@/i18n/catalog/chat";

type DraftSetters = Pick<
  ChatActionsState,
  "setPendingVoucher" | "setPendingStockAdj" | "setPendingStockTransfer" | "setPendingStockTransferBatch"
>;

/** At most one of voucher, stock adjustment, stock transfer or transfer batch is pending at a time. */
function applyPendingDraft(data: ChatResponse, state: DraftSetters) {
  const { setPendingVoucher, setPendingStockAdj, setPendingStockTransfer, setPendingStockTransferBatch } = state;
  if (data.voucherDraft) {
    setPendingVoucher(data.voucherDraft);
    setPendingStockAdj(null);
    setPendingStockTransfer(null);
    setPendingStockTransferBatch(null);
  } else if (data.stockAdjustmentDraft) {
    setPendingStockAdj(data.stockAdjustmentDraft);
    setPendingVoucher(null);
    setPendingStockTransfer(null);
    setPendingStockTransferBatch(null);
  } else if (data.stockTransferDraft) {
    setPendingStockTransfer(data.stockTransferDraft);
    setPendingStockTransferBatch(null);
    setPendingVoucher(null);
    setPendingStockAdj(null);
  } else if (data.stockTransferDrafts && data.stockTransferDrafts.length > 0) {
    setPendingStockTransferBatch(data.stockTransferDrafts);
    setPendingStockTransfer(null);
    setPendingVoucher(null);
    setPendingStockAdj(null);
  } else {
    // A plain reply (including the one to "transfer created") keeps the batch: its other drafts still await review.
    setPendingStockTransfer(null);
  }
}

function applyFilePatchDrafts(data: ChatResponse, state: ChatActionsState) {
  if (data.filePatchDrafts && data.filePatchDrafts.length > 0) {
    state.setPendingFilePatches(data.filePatchDrafts);
    state.setAppliedPatchFiles(() => new Set());
    state.setPerFilePushResult(() => ({}));
  } else {
    state.setPendingFilePatches([]);
  }
}

function rememberReadFiles(data: ChatResponse, state: ChatActionsState) {
  const readFiles = data.readFiles;
  if (readFiles && readFiles.length > 0) {
    state.setSessionReadFiles((prev) => {
      const next = [...prev];
      for (const f of readFiles) {
        if (!next.includes(f)) next.push(f);
      }
      return next;
    });
  }
}

/** Each result card shows the reply's value or is cleared. */
function applyResultCards(data: ChatResponse, state: ChatActionsState) {
  state.setVoucherSearchResults(
    data.voucherSearchResults && data.voucherSearchResults.length > 0 ? data.voucherSearchResults : null
  );
  state.setPendingStockItem(data.stockItemDraft ?? null);
  state.setPendingPriceUpdate(data.priceUpdateDraft ?? null);
  state.setAccountQueryResult(data.accountQueryResult ?? null);
  state.setVerifyContainerDraft(data.verifyContainerDraft ?? null);
  state.setDataQueryResult(data.dataQueryResult ?? null);
}

/** Show an assistant reply: provider, suggestions, drafts, results and the files it read. */
export function applyChatResponse(data: ChatResponse, state: ChatActionsState) {
  state.refetchHistory();
  state.setMessage("");
  if (data.provider) state.setLastUsedProvider(data.provider);
  if (data.suggestions && data.suggestions.length > 0) state.setSuggestions(data.suggestions);
  applyPendingDraft(data, state);
  applyResultCards(data, state);
  applyFilePatchDrafts(data, state);
  rememberReadFiles(data, state);
}

type SendChatMessage = (message: string) => void;

export async function confirmVoucherDraft(
  edited: VoucherDraft,
  sessionId: string,
  setPendingVoucher: ChatActionsState["setPendingVoucher"],
  send: SendChatMessage
) {
  try {
    const voucherNumber = `AI-${Date.now()}`;
    const body = {
      voucher: {
        voucherNumber,
        voucherType: edited.type,
        voucherDate: edited.date,
        description: edited.description,
        optional: edited.optional ?? false,
      },
      entries: edited.entries.map((e) => ({
        ledgerAccountId: e.accountId,
        debitAmount: String(e.debit || 0),
        creditAmount: String(e.credit || 0),
        narration: edited.description,
      })),
    };
    const res = await apiRequest("POST", "/api/vouchers/with-entries", body);
    const resData = await res.json();
    setPendingVoucher(null);
    apiRequest("POST", "/api/chatbot/log-action", {
      sessionId,
      prompt: edited.description,
      draftJson: edited,
      actionType: "voucher",
      createdRecordId: resData?.id || null,
      status: "confirmed",
    }).catch(() => {
      // Action logging is analytics only; the confirmed voucher must still be reported to the chat.
    });
    send(
      `Voucher created: ${edited.type} of $${Math.max(...edited.entries.map((e) => e.debit || e.credit))} on ${edited.date}`
    );
  } catch (err) {
    send(`Voucher creation failed: ${getErrorDetails(err).message}`);
  }
}

// Defense in depth: even though the confirm button is gated in the UI,
// never let an incomplete draft (unresolved location candidates, missing/
// equal source & destination, or no items) reach the confirm API — this
// is exactly the shape that previously produced a raw "Source and
// destination locations are required" 400 the assistant couldn't explain.
function isIncompleteTransferDraft(resolved: StockTransferDraft): boolean {
  const items = resolved.items.filter((i) => (Number(i.quantity) || 0) > 0);
  return Boolean(
    resolved.locationCandidates?.length ||
    !(Number(resolved.sourceLocationId) > 0) ||
    !(Number(resolved.destinationLocationId) > 0) ||
    resolved.sourceLocationId === resolved.destinationLocationId ||
    items.length === 0
  );
}

function transferCreatedMessage(resolved: StockTransferDraft, optional: boolean, voucherRef: string): string {
  return optional
    ? `Optional stock transfer draft created from "${resolved.sourceLocationName}" to "${resolved.destinationLocationName}"${voucherRef}. ${resolved.items.length} item(s). Inventory has NOT moved — open Stock Transfers to review and approve/post it.`
    : `Stock transfer created from "${resolved.sourceLocationName}" to "${resolved.destinationLocationName}" on ${resolved.date}. ${resolved.items.length} item(s) transferred.`;
}

/** Resolves true once the server has created the transfer. */
export async function confirmStockTransferDraft(
  resolved: StockTransferDraft,
  sessionId: string,
  setPendingStockTransfer: ChatActionsState["setPendingStockTransfer"],
  send: SendChatMessage
): Promise<boolean> {
  if (isIncompleteTransferDraft(resolved)) {
    send(
      "This draft is incomplete (missing a resolved source/destination location or item quantities), so I didn't submit it. Please provide the exact source location, destination location, and item(s)/quantities."
    );
    return false;
  }
  try {
    // AI-suggested analysis drafts default to optional=true (no inventory movement
    // until approved through the normal stock transfer workflow). Manual/direct
    // drafts (optional undefined) keep prior behavior of creating a real transfer.
    const optional = resolved.optional === true;
    const resp = await fetch("/api/chatbot/confirm-stock-transfer", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        date: resolved.date,
        sourceLocationId: resolved.sourceLocationId,
        destinationLocationId: resolved.destinationLocationId,
        notes: resolved.notes || "",
        items: resolved.items.map((i) => ({ stockItemId: i.stockItemId, quantity: i.quantity })),
        optional,
        analysisSummary: resolved.analysisSummary || undefined,
        analysisDateRange: resolved.analysisDateRange || undefined,
        sessionId,
        prompt: `Transfer stock from ${resolved.sourceLocationName} to ${resolved.destinationLocationName}`,
      }),
      credentials: "include",
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.message || chatText("chat.transferFailed"));
    setPendingStockTransfer(null);
    const voucherRef = data.voucher?.voucherNumber ? ` (voucher ${data.voucher.voucherNumber})` : "";
    send(transferCreatedMessage(resolved, optional, voucherRef));
    return true;
  } catch (err) {
    send(`Stock transfer failed: ${getErrorDetails(err).message}`);
    return false;
  }
}
