// Extracted from ./LocationWhatsappScheduleDialogView.tsx
import { releaseDebtEnglish } from "@/i18n/finalCloseoutTranslations";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";

export function LocationWhatsappScheduleDialogSection4({
  includeZeroStock,
  setIncludeZeroStock,
  includeNegativeStock,
  setIncludeNegativeStock,
}: {
  includeZeroStock: boolean;
  setIncludeZeroStock: Dispatch<SetStateAction<boolean>>;
  includeNegativeStock: boolean;
  setIncludeNegativeStock: Dispatch<SetStateAction<boolean>>;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="flex items-center justify-between gap-3 rounded-md border p-3">
        <div>
          <Label htmlFor="location-stock-zero">{releaseDebtEnglish("Include zero stock")}</Label>
          <p className="text-xs text-muted-foreground">
            {releaseDebtEnglish("Add items whose current quantity is zero.")}
          </p>
        </div>
        <Switch
          id="location-stock-zero"
          checked={includeZeroStock}
          onCheckedChange={setIncludeZeroStock}
          data-testid="switch-location-stock-zero"
        />
      </div>
      <div className="flex items-center justify-between gap-3 rounded-md border p-3">
        <div>
          <Label htmlFor="location-stock-negative">{releaseDebtEnglish("Include negative stock")}</Label>
          <p className="text-xs text-muted-foreground">
            {releaseDebtEnglish("Include negative quantities in the PDF.")}
          </p>
        </div>
        <Switch
          id="location-stock-negative"
          checked={includeNegativeStock}
          onCheckedChange={setIncludeNegativeStock}
          data-testid="switch-location-stock-negative"
        />
      </div>
    </div>
  );
}
