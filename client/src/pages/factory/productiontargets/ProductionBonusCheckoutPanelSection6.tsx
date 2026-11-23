// Extracted from ./ProductionBonusCheckoutPanel.tsx
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { PaymentRow } from "@/pages/factory/productiontargets/ProductionBonusCheckoutPanelSummarizeByWorker";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { useProductionBonusCheckoutPanelState } from "./useProductionBonusCheckoutPanelState";
import type { UseMutationResult } from "@tanstack/react-query";

export function ProductionBonusCheckoutPanelSection6({
  reverse,
  setReverse,
  t,
  reverseReason,
  setReverseReason,
  reverseMutation,
}: {
  reverse: PaymentRow | null;
  setReverse: Dispatch<SetStateAction<PaymentRow | null>>;
  t: ReturnType<typeof useProductionBonusCheckoutPanelState>["t"];
  reverseReason: string;
  setReverseReason: Dispatch<SetStateAction<string>>;
  reverseMutation: UseMutationResult<unknown, Error, void, unknown>;
}) {
  return (
    <Dialog
      open={Boolean(reverse)}
      onOpenChange={(open) => {
        if (!open) setReverse(null);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("reverseTitle")}</DialogTitle>
          <DialogDescription>{t("reverseHint")}</DialogDescription>
        </DialogHeader>
        <label className="space-y-1 text-sm">
          {t("reason")}
          <Input
            value={reverseReason}
            onChange={(event) => setReverseReason(event.target.value)}
            placeholder={t("reasonHint")}
          />
        </label>
        <DialogFooter>
          <Button variant="outline" onClick={() => setReverse(null)}>
            {t("cancel")}
          </Button>
          <Button
            variant="destructive"
            disabled={!reverseReason.trim() || reverseMutation.isPending}
            onClick={() => reverseMutation.mutate()}
          >
            {t("confirmReverse")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
