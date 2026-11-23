// Extracted from ./DetailsCustomNetPositionView.tsx
import { CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Equal, RotateCcw } from "lucide-react";

export function CustomNetPositionViewSection1({
  hiddenShownCount,
  showAll,
  isPositive,
  formatAmount,
  customNet,
}: {
  hiddenShownCount: number;
  showAll: () => void;
  isPositive: boolean;
  formatAmount: (n: number) => string;
  customNet: number;
}) {
  return (
    <CardHeader className="pb-3">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <CardTitle className="text-base">Custom Net Position View</CardTitle>
          <p className="text-xs text-muted-foreground mt-0.5">
            Hide accounts to see an adjusted subtotal — does not affect the real Net Position
          </p>
        </div>
        <div className="flex items-center gap-2">
          {hiddenShownCount > 0 && (
            <Button size="sm" variant="outline" onClick={showAll} data-testid="button-show-all-accounts">
              <RotateCcw className="h-3.5 w-3.5 mr-1.5" />
              Show all ({hiddenShownCount} hidden)
            </Button>
          )}
          <div
            className={`flex items-center gap-2 px-3 py-1.5 rounded-md text-sm font-bold font-mono ${isPositive ? "bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-300" : "bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300"}`}
          >
            <Equal className="h-3.5 w-3.5" />
            {formatAmount(customNet)}
          </div>
        </div>
      </div>
    </CardHeader>
  );
}
