// Extracted from ./SupplierDialogs.tsx
import { DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { UseMutationResult } from "@tanstack/react-query";
import type { BulkFxPreviewResult } from "@/lib/bulkFxOffline";

export function SupplierBulkFxDialogForm({
  bulkFxForm,
  setBulkFxForm,
  setBulkFxOpen,
  bulkFxPreviewMutation,
}: {
  bulkFxForm: {
    fromCurrencyCode: string;
    totalAmount: string;
    fxRateToUsd: string;
    date: string;
    notes: string;
    order: "oldest" | "newest";
  };
  setBulkFxForm: Dispatch<
    SetStateAction<{
      fromCurrencyCode: string;
      totalAmount: string;
      fxRateToUsd: string;
      date: string;
      notes: string;
      order: "oldest" | "newest";
    }>
  >;
  setBulkFxOpen: (val: boolean) => void;
  bulkFxPreviewMutation: UseMutationResult<BulkFxPreviewResult, Error, void, unknown>;
}) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label htmlFor="factory-supplier-bulkfxdialog-23">Currency</Label>
          <Input
            id="factory-supplier-bulkfxdialog-23"
            value={bulkFxForm.fromCurrencyCode}
            onChange={(e) =>
              setBulkFxForm(
                (f: {
                  fromCurrencyCode: string;
                  totalAmount: string;
                  fxRateToUsd: string;
                  date: string;
                  notes: string;
                  order: "oldest" | "newest";
                }) => ({ ...f, fromCurrencyCode: e.target.value.toUpperCase() })
              )
            }
            maxLength={10}
            placeholder="EUR"
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="factory-supplier-bulkfxdialog-24">Total Amount</Label>
          <NumericInput
            id="factory-supplier-bulkfxdialog-24"
            step="0.01"
            value={bulkFxForm.totalAmount}
            onChange={(e) =>
              setBulkFxForm(
                (f: {
                  fromCurrencyCode: string;
                  totalAmount: string;
                  fxRateToUsd: string;
                  date: string;
                  notes: string;
                  order: "oldest" | "newest";
                }) => ({ ...f, totalAmount: e.target.value })
              )
            }
            placeholder="e.g. 50000"
          />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label htmlFor="factory-supplier-bulkfxdialog-25">
            1 {bulkFxForm.fromCurrencyCode || "CCY"} = X USD (rate)
          </Label>
          <NumericInput
            id="factory-supplier-bulkfxdialog-25"
            step="0.0001"
            value={bulkFxForm.fxRateToUsd}
            onChange={(e) =>
              setBulkFxForm(
                (f: {
                  fromCurrencyCode: string;
                  totalAmount: string;
                  fxRateToUsd: string;
                  date: string;
                  notes: string;
                  order: "oldest" | "newest";
                }) => ({ ...f, fxRateToUsd: e.target.value })
              )
            }
            placeholder="e.g. 1.08"
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="factory-supplier-bulkfxdialog-26">Entry Date</Label>
          <Input
            id="factory-supplier-bulkfxdialog-26"
            type="date"
            value={bulkFxForm.date}
            onChange={(e) =>
              setBulkFxForm(
                (f: {
                  fromCurrencyCode: string;
                  totalAmount: string;
                  fxRateToUsd: string;
                  date: string;
                  notes: string;
                  order: "oldest" | "newest";
                }) => ({ ...f, date: e.target.value })
              )
            }
          />
        </div>
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={() => setBulkFxOpen(false)}>
          Cancel
        </Button>
        <Button
          onClick={() => bulkFxPreviewMutation.mutate(undefined)}
          disabled={
            bulkFxPreviewMutation.isPending ||
            !bulkFxForm.fromCurrencyCode ||
            !bulkFxForm.totalAmount ||
            !bulkFxForm.fxRateToUsd
          }
        >
          {bulkFxPreviewMutation.isPending ? "Loading preview..." : "Preview Settlement"}
        </Button>
      </DialogFooter>
    </div>
  );
}
