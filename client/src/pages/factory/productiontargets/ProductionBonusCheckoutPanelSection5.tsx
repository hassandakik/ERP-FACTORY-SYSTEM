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
import type { Offer } from "@/pages/factory/productiontargets/ProductionBonusCheckoutPanelSummarizeByWorker";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { useProductionBonusCheckoutPanelState } from "./useProductionBonusCheckoutPanelState";
import type { UseMutationResult } from "@tanstack/react-query";

export function ProductionBonusCheckoutPanelSection5({
  editingRate,
  setEditingRate,
  t,
  newRate,
  setNewRate,
  saveRate,
}: {
  editingRate: Offer | null;
  setEditingRate: Dispatch<SetStateAction<Offer | null>>;
  t: ReturnType<typeof useProductionBonusCheckoutPanelState>["t"];
  newRate: string;
  setNewRate: Dispatch<SetStateAction<string>>;
  saveRate: UseMutationResult<unknown, Error, void, unknown>;
}) {
  return (
    <Dialog
      open={Boolean(editingRate)}
      onOpenChange={(open) => {
        if (!open) setEditingRate(null);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("rateTitle")}</DialogTitle>
          <DialogDescription>
            {t("rateHint")} {editingRate?.workerName}.
          </DialogDescription>
        </DialogHeader>
        <label className="space-y-1 text-sm">
          {t("perExtra")}
          <Input
            type="number"
            min="0.0001"
            max="10000"
            step="0.0001"
            value={newRate}
            onChange={(e) => setNewRate(e.target.value)}
          />
        </label>
        <DialogFooter>
          <Button variant="outline" onClick={() => setEditingRate(null)}>
            {t("cancel")}
          </Button>
          <Button
            disabled={saveRate.isPending || !/^\d+(?:\.\d{1,4})?$/.test(newRate) || Number(newRate) <= 0}
            onClick={() => saveRate.mutate()}
          >
            {t("saveRate")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
