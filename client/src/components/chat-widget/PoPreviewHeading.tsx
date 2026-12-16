// Extracted from ./POImportDraftCard.tsx
import { ShoppingCart, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

export function PoPreviewHeading({ unresolvedCount, onDismiss }: { unresolvedCount: number; onDismiss: () => void }) {
  return (
    <div className="px-3 py-2 bg-warning-soft flex items-center justify-between gap-2">
      <div className="flex items-center gap-2">
        <ShoppingCart className="h-4 w-4 text-warning-soft-foreground shrink-0" />
        <span className="text-sm font-semibold text-warning-soft-foreground">PO Import Preview</span>
        {unresolvedCount > 0 && (
          <Badge variant="warning" className="text-[11px] px-1.5">
            {unresolvedCount} unresolved
          </Badge>
        )}
      </div>
      <Button
        aria-label="Dismiss"
        variant="ghost"
        size="icon"
        className="h-5 w-5"
        onClick={onDismiss}
        data-testid="button-dismiss-po-import"
      >
        <X className="h-3 w-3" />
      </Button>
    </div>
  );
}
