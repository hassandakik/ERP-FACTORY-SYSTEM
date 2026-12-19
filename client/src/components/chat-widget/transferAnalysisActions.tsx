import { Minus } from "lucide-react";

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
        {hasAmbiguousLocation
          ? "Please resolve the location choice above before confirming."
          : !hasValidLocations
            ? "This draft is missing a valid source and/or destination location and can't be confirmed."
            : "Add at least one item with a quantity greater than 0 before confirming."}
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
        title="Remove suggestion"
      >
        <Minus className="h-3.5 w-3.5" />
      </button>
    )
  );
}

export function analysisRowClass(isAnalysis: boolean) {
  return isAnalysis && "bg-background/40";
}
