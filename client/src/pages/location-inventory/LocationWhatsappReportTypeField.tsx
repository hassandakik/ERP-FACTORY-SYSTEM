// Extracted from ./LocationWhatsappScheduleDialogView.tsx
import { releaseDebtEnglish } from "@/i18n/finalCloseoutTranslations";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";

export function LocationWhatsappReportTypeField({
  includeCost,
  setIncludeCost,
  canSendWithCost,
}: {
  includeCost: boolean;
  setIncludeCost: Dispatch<SetStateAction<boolean>>;
  canSendWithCost: boolean;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor="location-stock-report-type">Report type</Label>
      <Select
        value={includeCost ? "with_cost" : "no_cost"}
        onValueChange={(value) => setIncludeCost(value === "with_cost")}
      >
        <SelectTrigger id="location-stock-report-type" data-testid="select-location-stock-report-type">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="no_cost">{releaseDebtEnglish("WITHOUT COST")}</SelectItem>
          <SelectItem value="with_cost" disabled={!canSendWithCost}>
            WITH COST{canSendWithCost ? "" : " — permission required"}
          </SelectItem>
        </SelectContent>
      </Select>
      {!canSendWithCost && (
        <p className="text-xs text-muted-foreground">
          WITH COST requires both Cost Price / Avg Rate and Total Inventory Value permission. Existing WITH COST
          schedules remain visible but cannot be modified until changed to WITHOUT COST by an authorized user.
        </p>
      )}
    </div>
  );
}
