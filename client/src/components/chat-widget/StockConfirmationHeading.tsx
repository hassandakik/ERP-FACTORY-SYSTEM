// Extracted from ./ConfirmCards.tsx
import { Package, X } from "lucide-react";
import { Button } from "@/components/ui/button";

export function StockConfirmationHeading({
  onDismiss,
  isSubmitting,
}: {
  onDismiss: () => void;
  isSubmitting: boolean;
}) {
  return (
    <div className="px-3 py-2 bg-success-soft flex items-center justify-between gap-2">
      <div className="flex items-center gap-2">
        <Package className="h-4 w-4 text-success-soft-foreground shrink-0" />
        <span className="text-sm font-semibold text-success-soft-foreground">Create Stock Item?</span>
      </div>
      <Button
        aria-label="Dismiss"
        variant="ghost"
        size="icon"
        className="h-5 w-5"
        onClick={onDismiss}
        disabled={isSubmitting}
      >
        <X className="h-3 w-3" />
      </Button>
    </div>
  );
}
