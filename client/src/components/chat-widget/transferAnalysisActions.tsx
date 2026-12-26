import { Minus } from "lucide-react";
import { chatText, ChatMessage } from "@/i18n/catalog/chat";

export function renderDraftWarning(
  hasNoSuggestions: boolean,
  isDraftIncomplete: boolean,
  hasAmbiguousLocation: boolean,
  hasValidLocations: boolean
) {
  return (
    !hasNoSuggestions &&
    isDraftIncomplete && (
      <p className="text-[11px] text-destructive border-t pt-1">
        {hasAmbiguousLocation ? (
          <ChatMessage k="chat.pleaseResolve" />
        ) : !hasValidLocations ? (
          <ChatMessage k="chat.draftMissingValid" />
        ) : (
          <ChatMessage k="chat.addLeastOneItem" />
        )}
      </p>
    )
  );
}

export function renderRemoveItemButton(isAnalysis: boolean, removeItem: (idx: number) => void, i: number) {
  return (
    isAnalysis && (
      <button
        type="button"
        onClick={() => removeItem(i)}
        className="text-muted-foreground hover:text-destructive"
        data-testid={`button-remove-transfer-item-${i}`}
        title={chatText("chat.removeSuggestion")}
      >
        <Minus className="h-3.5 w-3.5" />
      </button>
    )
  );
}

export function analysisRowClass(isAnalysis: boolean) {
  return isAnalysis && "bg-background/40";
}
