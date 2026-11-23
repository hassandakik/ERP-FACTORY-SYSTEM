// Extracted from ./ProductionBonusCheckoutPanel.tsx
import { Pencil, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ProductionBonusWeeklySheet } from "./ProductionBonusWeeklySheet";
import type { useProductionBonusCheckoutPanelState } from "./useProductionBonusCheckoutPanelState";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { ExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import type { Offer } from "@/pages/factory/productiontargets/ProductionBonusCheckoutPanelSummarizeByWorker";
import type { PaymentRow } from "@/pages/factory/productiontargets/ProductionBonusCheckoutPanelSummarizeByWorker";
import type { Method } from "@/pages/factory/productiontargets/ProductionBonusCheckoutPanelSummarizeByWorker";

export function ProductionBonusCheckoutPanelSection1({
  from,
  to,
  visibleGroups,
  isLoading,
  activeSelection,
  manualMode,
  manualAmounts,
  manuallyPaidIds,
  setManualAmounts,
  setManualSelected,
  setSelected,
  recordChanges,
  offers,
  payments,
  method,
  setEditingRate,
  setNewRate,
  t,
  setReverse,
  setReverseReason,
}: {
  from: string;
  to: string;
  visibleGroups: ReturnType<typeof useProductionBonusCheckoutPanelState>["visibleGroups"];
  isLoading: boolean;
  activeSelection: number[];
  manualMode: boolean;
  manualAmounts: Record<number, string>;
  manuallyPaidIds: number[];
  setManualAmounts: Dispatch<SetStateAction<Record<number, string>>>;
  setManualSelected: Dispatch<SetStateAction<number[]>>;
  setSelected: Dispatch<SetStateAction<number[]>>;
  recordChanges: ExistingRecordChangeAccess;
  offers: Offer[];
  payments: { payments: PaymentRow[] } | undefined;
  method: Method;
  setEditingRate: Dispatch<SetStateAction<Offer | null>>;
  setNewRate: Dispatch<SetStateAction<string>>;
  t: ReturnType<typeof useProductionBonusCheckoutPanelState>["t"];
  setReverse: Dispatch<SetStateAction<PaymentRow | null>>;
  setReverseReason: Dispatch<SetStateAction<string>>;
}) {
  return (
    <ProductionBonusWeeklySheet
      from={from}
      to={to}
      workers={visibleGroups}
      loading={isLoading}
      selected={activeSelection}
      manualMode={manualMode}
      manualAmounts={manualAmounts}
      manuallyPaidIds={manuallyPaidIds}
      onAmountChange={(workerId, amount) => setManualAmounts((previous) => ({ ...previous, [workerId]: amount }))}
      onToggle={(workerId, checked) => {
        const update = (previous: number[]) =>
          checked ? [...new Set([...previous, workerId])] : previous.filter((id) => id !== workerId);
        if (manualMode) setManualSelected(update);
        else setSelected(update);
      }}
      renderDayActions={(workerId, date) => {
        if (manualMode || !recordChanges.allowed) return null;
        const day = offers.find((row) => row.workerId === workerId && row.date === date);
        if (!day) return null;
        const payment = (payments?.payments ?? []).find((row) => row.workerId === workerId && row.date === date);
        const canEditRate =
          method === "standard" &&
          day.extra > 0 &&
          (day.status === "pending" ||
            day.status === "approved" ||
            (day.status === "needs_setup" && day.issue?.includes("rate")));
        if (!canEditRate && payment?.paymentStatus !== "POSTED") return null;
        return (
          <div className="mt-1 flex flex-wrap justify-center gap-1">
            {canEditRate && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 px-2 text-xs"
                onClick={() => {
                  setEditingRate(day);
                  setNewRate(day.lines[0]?.rate ?? "");
                }}
              >
                <Pencil className="mr-1 h-3 w-3" />
                {t("editRate")}
              </Button>
            )}
            {payment?.paymentStatus === "POSTED" && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 px-2 text-xs"
                onClick={() => {
                  setReverse(payment);
                  setReverseReason("");
                }}
              >
                <RotateCcw className="mr-1 h-3 w-3" />
                {t("reverse")}
              </Button>
            )}
          </div>
        );
      }}
    />
  );
}
